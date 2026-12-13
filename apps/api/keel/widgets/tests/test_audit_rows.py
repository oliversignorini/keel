"""Audit rows the demo slice's own services write. These live with the slice
so removing it (``scripts/init.ts``) leaves no test importing it."""

import pytest

from keel.accounts.models import User
from keel.audit.models import AuditLog
from keel.organizations.models import Organization
from keel.widgets import services as widget_services
from keel.widgets.models import Widget

pytestmark = pytest.mark.django_db(transaction=True)


def _org() -> Organization:
    owner = User.objects.create_user(email="owner@example.com", password="s3cret-pass")
    return Organization.objects.create(name="Acme", slug="acme", created_by=owner)


def test_created_widget_row_carries_the_actor(django_capture_on_commit_callbacks) -> None:
    org = _org()
    owner = User.objects.create_user(email="creator@example.com", password="s3cret-pass")

    with django_capture_on_commit_callbacks(execute=True):
        widget = widget_services.create_widget(
            organization=org, name="A widget", description="", status="active", actor=owner
        )

    row = AuditLog.objects.get(action="widget.created", target_id=str(widget.pk))
    assert row.actor_id == owner.pk
    assert row.organization_id == org.pk


def test_updated_widget_row_carries_the_impersonator(django_capture_on_commit_callbacks) -> None:
    org = _org()
    actor = User.objects.create_user(email="actor3@example.com", password="s3cret-pass")
    staff = User.objects.create_user(
        email="staff@example.com", password="s3cret-pass", is_staff=True
    )
    widget = Widget.objects.create(
        organization=org, name="Old name", description="", status="active", created_by=actor
    )

    with django_capture_on_commit_callbacks(execute=True):
        widget_services.update_widget(
            widget=widget, actor=actor, impersonator=staff, name="New name"
        )

    row = AuditLog.objects.get(action="widget.updated", target_id=str(widget.pk))
    assert row.actor_id == actor.pk
    assert row.impersonator_id == staff.pk


def test_deleted_rows_name_the_target_and_its_organization(
    django_capture_on_commit_callbacks,
) -> None:
    """A delete service returning ``None`` leaves ``@audited`` with no
    target: ``target_type``/``target_id`` blank and ``organization``
    null, so the row says nothing about *what* was deleted. The deleted
    row is returned instead, pk intact."""
    org = _org()
    actor = User.objects.create_user(email="deleter@example.com", password="s3cret-pass")
    widget = Widget.objects.create(
        organization=org, name="Doomed", description="", status="active", created_by=actor
    )
    widget_pk = widget.pk

    with django_capture_on_commit_callbacks(execute=True):
        widget_services.delete_widget(widget=widget, actor=actor)

    assert not Widget.objects.filter(pk=widget_pk).exists()
    row = AuditLog.objects.get(action="widget.deleted")
    assert row.target_type == "Widget"
    assert row.target_id == str(widget_pk)
    assert row.organization_id == org.pk
    assert row.actor_id == actor.pk
