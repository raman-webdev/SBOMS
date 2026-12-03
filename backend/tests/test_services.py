from decimal import Decimal

from app.models import Service


def _create_service(client, headers, **overrides):
    payload = {
        "name": "Air Conditioner Service",
        "description": "Inspection and cleaning",
        "category": "Repairs",
        "price": "75.00",
        "duration_minutes": 90,
        "is_active": True,
    }
    payload.update(overrides)
    return client.post("/api/v1/services", json=payload, headers=headers)


def test_customer_cannot_manage_services(client, customer_headers):
    response = _create_service(client, customer_headers)
    assert response.status_code == 403
    assert response.json()["code"] == "admin_required"


def test_admin_service_crud_and_soft_delete(client, admin_headers):
    created = _create_service(client, admin_headers)
    assert created.status_code == 201, created.text
    service_id = created.json()["id"]

    updated = client.patch(
        f"/api/v1/services/{service_id}",
        json={"price": "89.50", "name": "Premium AC Service"},
        headers=admin_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["price"] == "89.50"
    assert updated.json()["name"] == "Premium AC Service"

    deleted = client.delete(f"/api/v1/services/{service_id}", headers=admin_headers)
    assert deleted.status_code == 204

    public_detail = client.get(f"/api/v1/services/{service_id}")
    assert public_detail.status_code == 404

    admin_detail = client.get(f"/api/v1/services/{service_id}", headers=admin_headers)
    assert admin_detail.status_code == 200
    assert admin_detail.json()["is_active"] is False


def test_public_list_hides_inactive_services(client, db, admin_headers):
    active = Service(
        name="Active Service",
        price=Decimal("10.00"),
        duration_minutes=30,
        is_active=True,
    )
    inactive = Service(
        name="Hidden Service",
        price=Decimal("20.00"),
        duration_minutes=30,
        is_active=False,
    )
    db.add_all([active, inactive])
    db.commit()

    public = client.get("/api/v1/services")
    assert public.status_code == 200
    names = [item["name"] for item in public.json()["items"]]
    assert names == ["Active Service"]

    admin = client.get("/api/v1/services", headers=admin_headers)
    admin_names = [item["name"] for item in admin.json()["items"]]
    assert set(admin_names) == {"Active Service", "Hidden Service"}


def test_service_search_filter_sort_and_pagination(client, db):
    for index in range(5):
        db.add(
            Service(
                name=f"Cleaning Plan {index}",
                description="Home cleaning",
                category="Cleaning" if index % 2 == 0 else "Repairs",
                price=Decimal(50 + index * 10),
                duration_minutes=60,
                is_active=True,
            )
        )
    db.commit()

    search = client.get("/api/v1/services", params={"q": "Plan 3"})
    assert search.json()["total"] == 1

    filtered = client.get(
        "/api/v1/services",
        params={"category": "repairs", "min_price": "60", "max_price": "80"},
    )
    body = filtered.json()
    assert body["total"] == 2
    assert all(item["category"] == "Repairs" for item in body["items"])

    sorted_response = client.get(
        "/api/v1/services", params={"sort_by": "price", "order": "asc"}
    )
    prices = [Decimal(item["price"]) for item in sorted_response.json()["items"]]
    assert prices == sorted(prices)

    paged = client.get(
        "/api/v1/services", params={"page": 1, "page_size": 2, "sort_by": "created_at"}
    )
    assert paged.json()["total"] == 5
    assert paged.json()["pages"] == 3
    assert len(paged.json()["items"]) == 2


def test_service_update_requires_at_least_one_field(client, admin_headers, service):
    response = client.patch(
        f"/api/v1/services/{service.id}", json={}, headers=admin_headers
    )
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"


def test_categories_only_active(client, db):
    db.add_all(
        [
            Service(name="A", category="Alpha", price=Decimal("1"), duration_minutes=10),
            Service(
                name="B",
                category="Beta",
                price=Decimal("1"),
                duration_minutes=10,
                is_active=False,
            ),
        ]
    )
    db.commit()
    response = client.get("/api/v1/services/categories")
    assert response.status_code == 200
    assert response.json() == ["Alpha"]


def test_service_update_rejects_null_required_field(client, admin_headers, service):
    response = client.patch(
        f"/api/v1/services/{service.id}", json={"name": None}, headers=admin_headers
    )
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
