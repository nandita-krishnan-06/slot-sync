"""The scoring harness itself (Task 027a). If these are wrong, every
extraction result reported later is wrong too."""

from tests.extraction.scoring import KNOWN_FLAGS, Score, meets_bar, report, score

TRUTH = [
    {"weekday": 1, "start": "09:00", "end": "09:50", "subject": "CS201", "classroom": "LH-101",
     "subject_accept": ["Data Structures"]},
    {"weekday": 1, "start": "13:20", "end": "15:00", "subject": "CS291 Lab", "classroom": "CSL-2"},
    {"weekday": 3, "start": "10:50", "end": "11:40", "subject": "Digital Logic", "classroom": "Room 204"},
]  # fmt: skip


def row(weekday, start, end, subject, classroom, *flags):
    return {"weekday": weekday, "start": start, "end": end, "subject": subject,
            "classroom": classroom, "flags": list(flags)}  # fmt: skip


def test_truth_scores_perfectly_against_itself():
    s = score(TRUTH, TRUTH)
    assert (s.classes, s.found, s.fully_correct, s.missed, s.spurious) == (
        3,
        3,
        3,
        0,
        0,
    )
    assert s.unflagged_wrong == 0 and s.accuracy == 1.0 and meets_bar(s)


def test_a_course_name_is_accepted_for_a_code_and_case_and_spacing_are_ignored():
    proposal = [
        row(1, "09:00", "09:50", "data  structures", "lh-101"),
        row(1, "13:20", "15:00", "CS291 Lab", "CSL-2"),
        row(3, "10:50", "11:40", " Digital Logic ", "204"),  # "Room 204" == "204"
    ]
    assert score(proposal, TRUTH).fully_correct == 3


def test_a_wrong_time_is_a_spurious_row_and_a_missed_class():
    proposal = [row(1, "09:00", "09:50", "CS201", "LH-101"),
                row(1, "14:00", "14:50", "CS291 Lab", "CSL-2"),
                row(3, "10:50", "11:40", "Digital Logic", "Room 204")]  # fmt: skip
    s = score(proposal, TRUTH)
    assert (s.found, s.missed, s.spurious) == (2, 1, 1)
    # the h4 failure from the feasibility spike: wrong time, nothing flagged
    assert s.unflagged_wrong == 1 and not meets_bar(s)


def test_a_wrong_time_with_a_time_flag_is_flagged():
    proposal = [row(1, "14:00", "14:50", "CS291 Lab", "CSL-2", "merged_span")]
    assert score(proposal, TRUTH).unflagged_wrong == 0


def test_a_flag_only_counts_for_the_field_it_describes():
    # a missing-classroom flag does not warn about a wrong start time
    proposal = [row(1, "14:00", "14:50", "CS291 Lab", None, "classroom_missing")]
    assert score(proposal, TRUTH).unflagged_wrong == 1


def test_wrong_subject_and_classroom_need_their_own_flags():
    unwarned = [row(1, "09:00", "09:50", "CS2O1", "LH-101")]
    warned = [row(1, "09:00", "09:50", "CS2O1", "LH-101", "low_confidence")]
    batch = [row(1, "09:00", "09:50", "B1: CS201 / B2: CS203", "LH-101", "batch_split")]
    no_room = [row(1, "09:00", "09:50", "CS201", None, "classroom_missing")]
    assert score(unwarned, TRUTH).subject_wrong == 1
    assert score(unwarned, TRUTH).unflagged_wrong == 1
    assert score(warned, TRUTH).unflagged_wrong == 0
    assert score(batch, TRUTH).unflagged_wrong == 0
    assert score(no_room, TRUTH).classroom_wrong == 1
    assert score(no_room, TRUTH).unflagged_wrong == 0


def test_a_repeated_slot_counts_once_and_the_copy_is_spurious():
    proposal = [row(1, "09:00", "09:50", "CS201", "LH-101")] * 2
    s = score(proposal, TRUTH)
    assert (s.found, s.spurious, s.unflagged_wrong) == (1, 1, 1)
    flagged = [row(1, "09:00", "09:50", "CS201", "LH-101"),
               row(1, "09:00", "09:50", "CS201", "LH-101", "duplicate")]  # fmt: skip
    assert score(flagged, TRUTH).unflagged_wrong == 0


def test_returning_nothing_is_safe_but_misses_the_bar():
    # decision D7: an unknown layout returns no rows rather than wrong rows
    s = score([], TRUTH)
    assert (s.missed, s.unflagged_wrong, s.accuracy) == (3, 0, 0.0)
    assert not meets_bar(s)


def test_unknown_flags_are_reported_so_typos_cannot_count_as_warnings():
    s = score([row(1, "14:00", "14:50", "CS291 Lab", "CSL-2", "merged-span")], TRUTH)
    assert s.unknown_flags == {"merged-span"} and s.unflagged_wrong == 1


def test_scores_add_up_across_fixtures():
    total = score(TRUTH, TRUTH) + score([], TRUTH)
    assert (total.classes, total.fully_correct, total.missed) == (6, 3, 3)
    assert total.accuracy == 0.5
    assert total.edits == 3


def test_the_bar_is_ninety_percent():
    assert meets_bar(Score(classes=10, fully_correct=9))
    assert not meets_bar(Score(classes=10, fully_correct=8))
    assert not meets_bar(Score(classes=10, fully_correct=10, unflagged_wrong=1))


def test_report_has_one_line_per_fixture():
    text = report([("a.png", score(TRUTH, TRUTH)), ("b.png", score([], TRUTH))])
    assert len(text.splitlines()) == 3 and "3/3" in text and "0/3" in text


def test_flag_vocabulary_matches_decision_d6():
    assert KNOWN_FLAGS == {
        "low_confidence", "time_inferred", "merged_span", "unusual_time", "overlap",
        "duplicate", "subject_missing", "batch_split", "classroom_missing",
    }  # fmt: skip
