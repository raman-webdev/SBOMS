def test_register_and_login(client):
    payload = {
        "email": "newuser@example.com",
        "password": "StrongPass1",
        "full_name": "New User",
    }
    response = client.post("/api/v1/auth/register", json=payload)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["email"] == payload["email"]
    assert body["role"] == "CUSTOMER"
    assert "hashed_password" not in body

    login = client.post(
        "/api/v1/auth/login",
        data={"username": payload["email"], "password": payload["password"]},
    )
    assert login.status_code == 200, login.text
    assert login.json()["user"]["email"] == payload["email"]
    assert login.json()["token_type"] == "bearer"
    assert login.json()["access_token"]


def test_register_ignores_role_escalation_attempt(client):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "sneaky@example.com",
            "password": "StrongPass1",
            "full_name": "Sneaky User",
            "role": "ADMIN",
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["role"] == "CUSTOMER"


def test_register_duplicate_email(client, customer_user):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": customer_user.email,
            "password": "StrongPass1",
            "full_name": "Duplicate User",
        },
    )
    assert response.status_code == 409
    assert response.json()["code"] == "email_already_registered"


def test_register_rejects_weak_password(client):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "weak@example.com",
            "password": "onlyletters",
            "full_name": "Weak User",
        },
    )
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
    assert response.json()["errors"]


def test_login_wrong_password(client, customer_user):
    response = client.post(
        "/api/v1/auth/login",
        data={"username": customer_user.email, "password": "WrongPass1"},
    )
    assert response.status_code == 401
    assert response.json()["code"] == "invalid_credentials"


def test_me_requires_and_returns_user(client, customer_headers):
    unauthorized = client.get("/api/v1/auth/me")
    assert unauthorized.status_code == 401
    assert unauthorized.json()["code"] == "not_authenticated"

    response = client.get("/api/v1/auth/me", headers=customer_headers)
    assert response.status_code == 200
    assert response.json()["email"] == "customer@example.com"


def test_invalid_token_rejected(client):
    response = client.get(
        "/api/v1/auth/me", headers={"Authorization": "Bearer not-a-real-token"}
    )
    assert response.status_code == 401
    assert response.json()["code"] == "invalid_token"


def test_users_list_requires_admin(client, customer_headers, admin_headers):
    forbidden = client.get("/api/v1/users", headers=customer_headers)
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "admin_required"

    allowed = client.get("/api/v1/users", headers=admin_headers)
    assert allowed.status_code == 200
    body = allowed.json()
    assert body["total"] == 2
    assert body["page"] == 1
    assert len(body["items"]) == 2
