import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main
from main import app


@pytest.fixture()
def client():
    return TestClient(app)


def test_update_session_and_complete_flow(client):
    register = client.post(
        "/api/auth/register",
        json={
            "name": "Dr. Test",
            "email": "doctor-endpoint@example.com",
            "password": "SecurePass123",
            "role": "Doctor",
        },
    )
    assert register.status_code == 200
    token = register.json()["token"]

    patient = client.post(
        "/api/patients",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Alice Example", "email": "alice@example.com"},
    )
    assert patient.status_code == 200
    patient_id = patient.json()["patientId"]

    session = client.post(
        "/api/conversations/start",
        headers={"Authorization": f"Bearer {token}"},
        json={"patientId": patient_id, "consentStatus": True},
    )
    assert session.status_code == 200
    session_id = session.json()["id"]

    update = client.put(
        f"/api/conversations/{session_id}",
        headers={"Authorization": f"Bearer {token}"},
        json={"summary": "Follow-up planned", "soapNote": {"assessment": "Stable"}},
    )
    assert update.status_code == 200
    assert update.json()["summary"] == "Follow-up planned"
    assert update.json()["soapNote"]["assessment"] == "Stable"

    complete = client.post(
        f"/api/conversations/{session_id}/complete",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert complete.status_code == 200
    assert complete.json()["sessionStatus"] == "completed"


def test_complete_session_generates_soap_from_segments(client, monkeypatch):
    monkeypatch.setattr(
        main.openai_client,
        "generate_soap",
        lambda conversation: {
            "subjective": "Patient reports fever and cough.",
            "objective": "No vitals recorded.",
            "assessment": "Acute upper respiratory infection.",
            "plan": "Rest, hydration, and follow up if symptoms worsen.",
        },
    )

    register = client.post(
        "/api/auth/register",
        json={
            "name": "Dr. Soap",
            "email": "doctor-soap@example.com",
            "password": "SecurePass123",
            "role": "Doctor",
        },
    )
    token = register.json()["token"]

    patient = client.post(
        "/api/patients",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Bob Example", "email": "bob@example.com"},
    )
    patient_id = patient.json()["patientId"]

    session = client.post(
        "/api/conversations/start",
        headers={"Authorization": f"Bearer {token}"},
        json={"patientId": patient_id, "consentStatus": True},
    )
    session_id = session.json()["id"]

    segment = client.post(
        f"/api/conversations/{session_id}/segment",
        headers={"Authorization": f"Bearer {token}"},
        json={"speaker": "Patient", "text": "I have fever and cough since yesterday."},
    )
    assert segment.status_code == 200

    complete = client.post(
        f"/api/conversations/{session_id}/complete",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert complete.status_code == 200
    body = complete.json()
    assert body["sessionStatus"] == "completed"
    assert body["summary"] == "Patient reports fever and cough."
    assert body["soapNote"]["assessment"] == "Acute upper respiratory infection."


def test_patient_register_and_login_auto_generate_patient_record(client):
    register = client.post(
        "/api/auth/register",
        json={
            "name": "Patient Auto",
            "email": "patient-auto@example.com",
            "password": "SecurePass123",
            "role": "patient",
            "phone": "+911234567890",
        },
    )
    assert register.status_code == 200
    registered_user = register.json()["user"]
    assert registered_user["patientId"].startswith("patient-")

    record = client.get(
        "/api/patients/my-record",
        headers={"Authorization": f"Bearer {register.json()['token']}"},
    )
    assert record.status_code == 200
    assert record.json()["patientId"] == registered_user["patientId"]

    login = client.post(
        "/api/auth/login",
        json={"email": "patient-auto@example.com", "password": "SecurePass123"},
    )
    assert login.status_code == 200
    assert login.json()["user"]["patientId"] == registered_user["patientId"]
