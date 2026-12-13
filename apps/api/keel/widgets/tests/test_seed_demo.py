"""``manage.py seed_demo``'s demo widgets. Lives with the slice so removing
it (``scripts/init.ts``) leaves no test importing it."""

from io import StringIO

import pytest
from django.core.management import call_command

from keel.organizations.models import Organization
from keel.widgets.models import Widget

pytestmark = pytest.mark.django_db


def test_seeds_demo_widgets_once(settings) -> None:
    settings.DEBUG = True

    call_command("seed_demo", stdout=StringIO())
    organization = Organization.objects.get(slug="demo-org")
    count = Widget.objects.filter(organization=organization).count()
    assert count >= 1

    call_command("seed_demo", stdout=StringIO())
    assert Widget.objects.filter(organization=organization).count() == count
