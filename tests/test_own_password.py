"""Everyone choosing their own password, the first time or later (R34 to R36)."""

import logging

import pytest
from conftest import (
    CHOSEN,
    MIA,
    MIA_TOKEN,
    REFUSED,
    RIGHT,
    SAM,
    SAM_TOKEN,
    UNREACHABLE,
    WRONG,
    all_people,
    apart_from_the_count,
    assert_refused,
    bearer,
    change,
    is_let_in,
    person,
    token,
    version,
)

from backend import auth, db, people, sign_ins
from backend.schemas import PasswordChoice
from backend.sign_ins import SignInError

pytestmark = pytest.mark.usefixtures("clock")

TOO_SHORT = "Use at least 8 characters."
TOO_LONG = "Use at most 72 characters."


@pytest.mark.parametrize("must_choose", [True, False])
def test_choosing_a_password(shared_client, team, fake, clock, must_choose) -> None:
    change(SAM, must_change_password=must_choose, wrong_passwords=3)
    this_browser = token(**SAM_TOKEN)
    body = {"current_password": RIGHT, "password": CHOSEN}
    response = shared_client.post("/api/me/password", json=body, headers=bearer(this_browser))
    assert (response.status_code, response.content) == (204, b"")
    assert fake.calls == [
        ("check_password", ("sam", "sam@example.com", RIGHT)),
        ("choose_password", (this_browser, RIGHT, CHOSEN)),
    ]
    sam = person(SAM)
    assert (sam.must_change_password, sam.wrong_passwords) == (False, 0)
    assert (sam.kept_session, sam.signed_out_at) == ("sams-browser", clock.moment)
    assert version() == 1
    assert shared_client.get("/api/deals", headers=bearer(this_browser)).status_code == 200
    assert not is_let_in(shared_client, SAM_TOKEN, session_id="a-stolen-laptop")


def test_a_manager_can_change_their_own_password(choose, shared_client, fake) -> None:
    assert choose(who=MIA_TOKEN).status_code == 204
    assert is_let_in(shared_client, MIA_TOKEN)
    assert person(MIA).kept_session == "mias-browser"
    assert person(SAM).signed_out_at is None


def test_a_sign_in_renewed_during_a_change_of_password_is_refused(
    choose, shared_client, fake, clock
) -> None:
    renewed = []

    def renew() -> None:
        clock.move_on(2)
        renewed.append(clock.token_time())

    fake.during["choose_password"] = renew
    assert choose().status_code == 204
    assert not is_let_in(shared_client, SAM_TOKEN, session_id="a-stolen-laptop", iat=renewed[0])
    assert is_let_in(shared_client, SAM_TOKEN, iat=renewed[0])


@pytest.mark.parametrize("session_id", [None, ""])
def test_a_sign_in_with_no_session_keeps_none(choose, shared_client, session_id) -> None:
    who = SAM_TOKEN | {"session_id": session_id}
    assert choose(who=who).status_code == 204
    assert person(SAM).kept_session is None
    assert not is_let_in(shared_client, who)


@pytest.mark.parametrize("current", ["", "   ", None])
def test_a_blank_current_password_is_not_a_guess(choose, fake, current) -> None:
    before = all_people()
    assert_refused(choose(current=current), "current_password", "Required.")
    assert all_people() == before
    assert version() == 0
    assert fake.calls == []


def test_missing_passwords_are_not_a_guess(shared_client, team, fake) -> None:
    before = all_people()
    headers = bearer(token(**SAM_TOKEN))
    response = shared_client.post("/api/me/password", json={}, headers=headers)
    assert response.status_code == 422
    assert response.json()["errors"] == {"current_password": "Required.", "password": "Required."}
    assert all_people() == before
    assert version() == 0
    assert fake.calls == []


def test_a_wrong_current_password_changes_nothing(choose, fake) -> None:
    change(SAM, must_change_password=True)
    before = apart_from_the_count()
    assert_refused(choose(current=WRONG), "current_password", "Wrong password.")
    assert apart_from_the_count() == before
    assert person(SAM).wrong_passwords == 1
    assert version() == 0
    assert fake.calls == [("check_password", ("sam", "sam@example.com", WRONG))]


def test_a_wrong_current_password_counts_towards_the_five(ask, choose, shared_client, fake) -> None:
    for _ in range(people.MAX_WRONG_PASSWORDS - 1):  # the count is shared with the people routes
        assert ask("POST", f"/api/people/{SAM}/reset", password=WRONG).status_code == 422
    last = choose(who=MIA_TOKEN, current=WRONG)
    assert (last.status_code, last.json()) == (401, {"detail": REFUSED})
    assert not is_let_in(shared_client, MIA_TOKEN)
    assert choose(who=MIA_TOKEN).status_code == 401
    assert fake.named("choose_password") == []


@pytest.mark.parametrize("password", ["short-7", " " * 7, " " * 12])
def test_a_password_too_short_is_refused_before_supabase_is_asked(choose, fake, password) -> None:
    before = all_people()
    # With a wrong current one too, so a typing slip can't use up a guess.
    assert_refused(choose(current=WRONG, password=password), "password", TOO_SHORT)
    assert all_people() == before
    assert version() == 0
    assert fake.calls == []


def test_eight_characters_are_enough(choose) -> None:
    assert choose(password="eight-ch").status_code == 204


@pytest.mark.parametrize(
    ("password", "bytes_long"), [("x" * 73, 73), ("\u00e9" * 37, 74), ("\U0001f600" * 19, 76)]
)
def test_a_password_too_long_is_refused_before_supabase_is_asked(
    choose, fake, password, bytes_long
) -> None:
    """Supabase counts bytes, so an accented letter counts as two and an emoji as four."""
    assert len(password.encode()) == bytes_long
    before = all_people()
    # With a wrong current one too, as for one that's too short.
    assert_refused(choose(current=WRONG, password=password), "password", TOO_LONG)
    assert all_people() == before
    assert version() == 0
    assert fake.calls == []


@pytest.mark.parametrize("password", ["x" * 72, "\u00e9" * 36, "\U0001f600" * 18])
def test_seventy_two_bytes_are_not_too_many(choose, fake, password) -> None:
    assert choose(password=password).status_code == 204
    assert fake.named("choose_password")[0][2] == password


def test_half_a_character_is_counted_as_supabase_counts_it(shared_client, team, fake) -> None:
    """JSON can hold half of an emoji's pair, which has no bytes in UTF-8."""
    headers = bearer(token(**SAM_TOKEN)) | {"Content-Type": "application/json"}

    def send(halves: int):
        password = "\\ud83d" * halves
        content = f'{{"current_password": "{RIGHT}", "password": "{password}"}}'
        return shared_client.post("/api/me/password", content=content, headers=headers)

    assert_refused(send(25), "password", TOO_LONG)
    assert fake.calls == []
    assert send(24).status_code == 204


@pytest.mark.parametrize("code", ["same_password", "weak_password"])
def test_a_password_supabase_refuses_is_not_saved(choose, fake, code) -> None:
    field_name, message = sign_ins.KNOWN_ERRORS[code]

    def refuse() -> None:
        raise SignInError(message, field_name)

    fake.during["choose_password"] = refuse
    change(SAM, must_change_password=True)
    before = all_people()
    assert_refused(choose(), "password", message)
    assert all_people() == before
    assert version() == 0


def test_a_current_password_supabase_refuses_is_not_a_guess(choose, fake) -> None:
    """It was right a moment ago, when it was checked, so it has just been changed elsewhere."""
    field_name, message = sign_ins.KNOWN_ERRORS["current_password_invalid"]

    def refuse() -> None:
        raise SignInError(message, field_name)

    fake.during["choose_password"] = refuse
    change(SAM, must_change_password=True)
    before = all_people()
    assert_refused(choose(), "current_password", "Wrong password.")
    assert all_people() == before
    assert version() == 0


def test_no_password_is_chosen_when_supabase_does_not_answer(choose, fake) -> None:
    fake.failing = {"choose_password"}
    change(SAM, must_change_password=True)
    before = all_people()
    response = choose()
    assert (response.status_code, response.json()) == (503, {"detail": UNREACHABLE})
    assert all_people() == before
    assert version() == 0


@pytest.mark.parametrize("who", [SAM_TOKEN, MIA_TOKEN], ids=["rep", "manager"])
def test_an_authenticator_app_in_the_way_is_not_a_guess(choose, fake, who) -> None:
    """A thief can add one at Supabase, and it then refuses every change of password."""

    def refuse() -> None:
        raise SignInError(sign_ins.AUTHENTICATOR_ADDED)

    fake.during["choose_password"] = refuse
    before = all_people()
    response = choose(who=who)
    # Not a 401, which would show the sign-in screen instead of the message.
    assert (response.status_code, response.json()) == (
        503,
        {"detail": sign_ins.AUTHENTICATOR_ADDED},
    )
    assert all_people() == before
    assert version() == 0


def test_five_wrong_ones_cut_off_a_laptop_that_added_an_authenticator_app(
    choose, shared_client, fake
) -> None:
    def refuse() -> None:
        raise SignInError(sign_ins.AUTHENTICATOR_ADDED)

    fake.during["choose_password"] = refuse
    assert choose(who=MIA_TOKEN).status_code == 503
    laptop = MIA_TOKEN | {"session_id": "a-stolen-laptop"}
    assert is_let_in(shared_client, laptop)
    for _ in range(people.MAX_WRONG_PASSWORDS):
        choose(who=MIA_TOKEN, current=WRONG)
    assert not is_let_in(shared_client, laptop)


def test_a_chosen_password_is_never_logged_stored_or_repeated(choose, caplog) -> None:
    caplog.set_level(logging.DEBUG)
    answers = [
        choose(current=WRONG),
        choose(password="short-7"),
        choose(password=[CHOSEN]),
        choose(current={"x": RIGHT}),
        choose(),
    ]
    assert [answer.status_code for answer in answers] == [422, 422, 422, 422, 204]
    printed = repr(PasswordChoice(current_password=RIGHT, password=CHOSEN))
    everything = caplog.text + str(all_people()) + printed + "".join(a.text for a in answers)
    for password in (RIGHT, WRONG, CHOSEN, "short-7"):
        assert password not in everything


def test_the_made_up_user_can_change_their_password_and_stay(client) -> None:
    body = {"current_password": "anything", "password": CHOSEN}
    for _ in range(2):
        assert client.post("/api/me/password", json=body).status_code == 204
        assert client.get("/api/me").json()["email"] == auth.LOCAL_EMAIL
    wrong = client.post("/api/me/password", json=body | {"current_password": "wrong"})
    assert_refused(wrong, "current_password", "Wrong password.")


@pytest.mark.parametrize("column", ["signed_out_at", "removed_at"])
def test_no_password_is_chosen_by_someone_signed_out_meanwhile(
    choose, fake, after_the_check, column
) -> None:
    change(SAM, must_change_password=True)
    after_the_check(lambda: change(SAM, **{column: db.utc_now()}))
    response = choose()
    assert (response.status_code, response.json()) == (401, {"detail": REFUSED})
    assert person(SAM).must_change_password
    assert fake.named("choose_password") == []
    assert version() == 0


def test_a_change_of_password_under_way_does_not_undo_a_reset(
    ask, choose, shared_client, fake, after_the_check
) -> None:
    resets = []

    def reset_once() -> None:
        if not resets:  # the reset checks a password too
            resets.append(None)
            resets.append(ask("POST", f"/api/people/{SAM}/reset").status_code)

    after_the_check(reset_once)
    assert choose().status_code == 401
    assert resets == [None, 200]
    assert (person(SAM).must_change_password, person(SAM).kept_session) == (True, None)
    assert fake.named("choose_password") == []
    assert not is_let_in(shared_client, SAM_TOKEN)


def test_a_new_role_does_not_stop_a_change_of_password(choose, after_the_check) -> None:
    after_the_check(lambda: change(MIA, role="rep"))
    assert choose(who=MIA_TOKEN).status_code == 204
    assert person(MIA).role == "rep"
