"""Request and response shapes for the owner's private busy blocks (029d).

The owner types a block in local dates and times plus a zone, the same way
classes are typed; the server turns it into instants once (Task 029 D9).
Only the owner's own endpoints use these models: no other response in the
API has a field that could carry a block's label (D10).
"""

import uuid
from datetime import date, datetime
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    model_validator,
)

from app.busy_blocks.models import MAX_BLOCK_DAYS
from app.profiles.schemas import _blank_to_none, _length
from app.timetable.rules import parse_hhmm, wall_minute
from app.timetable.schemas import ClockTime, TimeZoneName

Label = Annotated[
    str | None, BeforeValidator(_blank_to_none), AfterValidator(_length(1, 80))
]


class BusyBlockIn(BaseModel):
    """Body of POST and PUT /api/v1/me/busy-blocks.

    Without `timezone` the block uses the active semester's zone, or
    Asia/Kolkata when there is no semester. A block may run overnight or
    over several days, up to 31.
    """

    model_config = ConfigDict(extra="forbid")

    start_date: date
    start: ClockTime
    end_date: date
    end: ClockTime
    timezone: TimeZoneName | None = None
    label: Label = None

    @model_validator(mode="after")
    def _valid_span(self) -> "BusyBlockIn":
        if self.start == "24:00":
            raise ValueError("a block starts at 23:59 at the latest")
        start = wall_minute(self.start_date, parse_hhmm(self.start))
        end = wall_minute(self.end_date, parse_hhmm(self.end))
        if end <= start:
            raise ValueError("a block must end after it starts")
        if (self.end_date - self.start_date).days > MAX_BLOCK_DAYS:
            raise ValueError(f"a block may last at most {MAX_BLOCK_DAYS} days")
        return self


class BusyBlockOut(BaseModel):
    id: uuid.UUID
    # As entered, in `timezone`. A time that a daylight-saving change skips
    # or repeats may read back as its nearest real reading.
    start_date: date
    start: str
    end_date: date
    end: str
    timezone: str
    starts_at: datetime
    ends_at: datetime
    label: str | None = Field(description="Only ever shown to the owner.")
