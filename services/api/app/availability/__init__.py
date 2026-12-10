"""Availability engine (milestones 11 and 12, Tasks 028 and 029).

Pure code apart from `load.py`: no requests and no clock. `load.py` copies
schedule facts out of PostgreSQL; `resolver.person_facts` turns them into
confirmed coverage and busy intervals for each person, applying exams,
cancellations, holidays and private busy blocks; the calculator turns those
into Free, Busy and Unknown time, common windows and free-until answers.
Nothing here is exposed to other users until milestone 13 adds an
authorized API.
"""
