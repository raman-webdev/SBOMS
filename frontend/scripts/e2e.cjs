const { chromium } = require("playwright-core");

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3000";
const API_URL = process.env.API_URL || "http://127.0.0.1:8000/api/v1";
const CHROME_PATH = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const SERVICE_NAME = `E2E Service ${Date.now().toString().slice(-6)}`;

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
  console.log("ok -", message);
}

function localSlot(days, hour = 10, minute = 30) {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  date.setHours(hour, minute, 0, 0);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function login(page, role) {
  const credentials =
    role === "admin"
      ? { email: "admin@sboms.com", password: "Admin123!" }
      : { email: "customer@sboms.com", password: "Customer123!" };
  await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(credentials.email);
  await page.getByLabel("Password").fill(credentials.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(role === "admin" ? "**/admin" : "**/dashboard");
}

async function logout(page) {
  await page.evaluate(() => window.localStorage.clear());
  await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
}

async function openBookingForm(page) {
  await page.goto(`${BASE_URL}/services`, { waitUntil: "networkidle" });
  await page.getByLabel("Search services").fill(SERVICE_NAME);
  await page.getByText(SERVICE_NAME).first().waitFor();
  await page.getByText(SERVICE_NAME).first().click();
  await page.getByRole("button", { name: "Book this service" }).click();
  await page.waitForURL("**/bookings/new?serviceId=*");
}

async function createBooking(page, slot, note) {
  await page.getByLabel("Date and time").fill(slot);
  await page.getByLabel("Notes for the provider (optional)").fill(note);
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await page.waitForURL("**/bookings");
  await page.getByText("Booking created!").waitFor();
}

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);

  await login(page, "admin");
  await page.goto(`${BASE_URL}/admin/services`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New service" }).click();
  await page.getByLabel("Service name").fill(SERVICE_NAME);
  await page.getByLabel("Category").fill("E2E");
  await page.getByLabel("Price (USD)").fill("45.50");
  await page.getByLabel("Duration (minutes)").fill("45");
  await page
    .getByLabel("Description")
    .fill("Created by the automated end-to-end check.");
  await page.getByRole("button", { name: "Create service" }).click();
  await page.getByText("Service created.").waitFor();
  await page.getByRole("cell", { name: SERVICE_NAME }).waitFor();
  assert(true, "admin created a service via the UI");

  await logout(page);
  await login(page, "customer");
  await openBookingForm(page);
  await createBooking(page, localSlot(2), "E2E cancel me");

  const cancelRow = page
    .locator("tr")
    .filter({ hasText: SERVICE_NAME })
    .first();
  await cancelRow.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Yes, cancel booking" }).click();
  await page.getByText("Booking cancelled.").waitFor();
  await page
    .locator("tr")
    .filter({ hasText: SERVICE_NAME })
    .filter({ hasText: "Cancelled" })
    .first()
    .waitFor();
  assert(true, "customer booked and cancelled a service via the UI");

  await openBookingForm(page);
  await createBooking(page, localSlot(4, 14, 0), "E2E lifecycle");
  assert(true, "customer created a second booking via the UI");

  await logout(page);
  await login(page, "admin");
  await page.goto(`${BASE_URL}/admin/bookings`, { waitUntil: "networkidle" });
  await page.getByLabel("Search bookings").fill("customer@sboms.com");
  const lifecycleRow = page
    .locator("tr")
    .filter({ hasText: SERVICE_NAME })
    .filter({ hasText: "Pending" })
    .first();
  await lifecycleRow.waitFor();
  await lifecycleRow.getByRole("button", { name: "View" }).click();
  await page.getByText("Current status").waitFor();

  for (const [status, label] of [
    ["CONFIRMED", "Confirmed"],
    ["IN_PROGRESS", "In progress"],
    ["COMPLETED", "Completed"],
  ]) {
    await page.getByLabel("Next booking status").selectOption(status);
    await page.getByRole("button", { name: "Update status" }).click();
    await page.getByText(`Booking moved to ${label}.`).waitFor();
  }
  await page.getByText("terminal state").waitFor();
  assert(true, "admin completed the PENDING -> COMPLETED lifecycle");

  const token = await page.evaluate(() =>
    window.localStorage.getItem("sboms.access_token"),
  );
  const invalidTransition = await page.evaluate(
    async ({ apiUrl, authToken }) => {
      const list = await fetch(`${apiUrl}/admin/bookings?page_size=100`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await list.json();
      const booking = data.items.find((item) => item.status === "COMPLETED");
      if (!booking) return { status: 0, code: "missing" };
      const response = await fetch(
        `${apiUrl}/admin/bookings/${booking.id}/status`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${authToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status: "PENDING" }),
        },
      );
      const body = await response.json();
      return { status: response.status, code: body.code };
    },
    { apiUrl: API_URL, authToken: token },
  );
  assert(
    invalidTransition.status === 409 &&
      invalidTransition.code === "invalid_status_transition",
    "reopening a completed booking is rejected with 409",
  );

  const customerContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const customerPage = await customerContext.newPage();
  customerPage.setDefaultTimeout(20000);
  await login(customerPage, "customer");
  await customerPage.goto(`${BASE_URL}/chat`, { waitUntil: "networkidle" });
  await customerPage.getByText("Support chat").first().waitFor();

  const chatMessage = `E2E live message ${Date.now()}`;
  await customerPage.getByPlaceholder(/Write a message/).fill(chatMessage);
  await customerPage.getByRole("button", { name: "Send" }).click();
  await customerPage.getByText(chatMessage).last().waitFor();
  assert(true, "customer sent a chat message via the UI");

  await page.goto(`${BASE_URL}/admin/chat`, { waitUntil: "networkidle" });
  await page.getByText(chatMessage).last().waitFor();
  const adminReply = `E2E admin reply ${Date.now()}`;
  await page.getByPlaceholder(/Write a message/).fill(adminReply);
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByText(adminReply).last().waitFor();
  await customerPage.getByText(adminReply).last().waitFor();
  assert(true, "admin reply was delivered to the customer in real time");

  await customerPage.getByRole("button", { name: "Notifications" }).click();
  await customerPage.getByText("Notifications", { exact: true }).waitFor();
  await customerPage
    .getByText("New message from System Administrator")
    .last()
    .waitFor();
  assert(true, "chat notification appeared in the customer notification bell");

  await customerContext.close();
  await browser.close();
  console.log("\nE2E PASSED");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
