"""Availability engine (milestone 11, Task 028).

Pure code: no database, no requests, no clock. A resolver turns stored
schedule facts into confirmed coverage and busy intervals for each person,
and the calculator turns those into Free, Busy and Unknown time, common
windows and free-until answers. Nothing here is exposed to users until the
resolver also knows about exceptions, holidays, exams and private busy
blocks (milestone 12) and milestone 13 adds an authorized API.
"""
