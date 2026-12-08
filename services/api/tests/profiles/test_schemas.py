"""Boundary validation for profile requests. No database needed."""

import uuid
from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from app.profiles.schemas import ProfileCreate, ProfileUpdate

UNIVERSITY = uuid.uuid4()
THIS_YEAR = datetime.now(UTC).year


def create(**fields) -> ProfileCreate:
    body = {"display_name": "Asha Rao", "username": "asha_rao"}
    body |= {"university_id": UNIVERSITY} if "custom_university" not in fields else {}
    return ProfileCreate(**(body | fields))


def test_valid_profile_is_normalised():
    profile = create(
        display_name="  José ",
        username="  Asha_Rao ",
        degree="  ",
        department=" CSE ",
        graduation_year=THIS_YEAR + 2,
    )
    assert profile.display_name == "José"  # trimmed and NFC
    assert profile.username == "asha_rao"  # lowercased
    assert profile.degree is None  # blank optional field becomes null
    assert profile.department == "CSE"


def test_custom_university():
    profile = create(custom_university=" Example College ")
    assert profile.university_id is None
    assert profile.custom_university == "Example College"


@pytest.mark.parametrize(
    "username",
    ["ab", "a" * 25, "1asha", "_asha", "asha-rao", "asha.rao", "āsha", "asha rao"],
)
def test_bad_usernames(username):
    with pytest.raises(ValidationError):
        create(username=username)


@pytest.mark.parametrize(
    "username", ["admin", "SlotSync", "support", "settings", "api"]
)
def test_reserved_usernames(username):
    with pytest.raises(ValidationError, match="reserved"):
        create(username=username)


@pytest.mark.parametrize(
    "fields",
    [
        {"display_name": "   "},
        {"display_name": "A" * 61},
        {"display_name": "Asha\x07"},
        {"degree": "D" * 81},
        {"graduation_year": THIS_YEAR - 11},
        {"graduation_year": THIS_YEAR + 9},
        {"custom_university": "X"},
    ],
)
def test_bad_fields(fields):
    with pytest.raises(ValidationError):
        create(**fields)


def test_university_must_be_exactly_one():
    with pytest.raises(ValidationError, match="not both"):
        create(custom_university="Example College", university_id=UNIVERSITY)
    with pytest.raises(ValidationError, match="not both"):
        ProfileCreate(display_name="Asha", username="asha_rao")


def test_unknown_fields_are_rejected():
    with pytest.raises(ValidationError):
        create(user_id=str(uuid.uuid4()))


def test_update_cannot_change_username():
    with pytest.raises(ValidationError):
        ProfileUpdate(username="new_name")


def test_update_cannot_remove_display_name():
    with pytest.raises(ValidationError):
        ProfileUpdate(display_name=None)


def test_update_sends_only_given_fields():
    update = ProfileUpdate(degree="B.Sc")
    assert update.model_dump(exclude_unset=True) == {"degree": "B.Sc"}


def test_update_can_clear_optional_fields():
    update = ProfileUpdate(degree=None, graduation_year=None)
    assert update.model_dump(exclude_unset=True) == {
        "degree": None,
        "graduation_year": None,
    }


def test_update_switching_university_needs_exactly_one():
    assert ProfileUpdate(custom_university="Example College").custom_university
    with pytest.raises(ValidationError):
        ProfileUpdate(custom_university="")
    with pytest.raises(ValidationError):
        ProfileUpdate(university_id=UNIVERSITY, custom_university="Example College")
