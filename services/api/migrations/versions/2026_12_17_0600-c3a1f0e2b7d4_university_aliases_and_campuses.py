"""Add short names and branch campuses to app.universities (Task 036a)

Students search for their university by the name they use, which is often a
short form ("VIT", "BITS Goa", "IIT Bombay") that the full name does not
contain. `aliases` holds those short forms for search. Branch campuses that
students name separately become their own rows, so a profile can say which
campus someone studies at (requested 2026-12-17).

The web app also matches the initials of each name ("VIT", "BITS", "IITB"),
so aliases only list forms that initials don't produce.

Revision ID: c3a1f0e2b7d4
Revises: 292a933f3e3b
Create Date: 2026-12-17 06:00:00

"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "c3a1f0e2b7d4"
down_revision: str | Sequence[str] | None = "292a933f3e3b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Fixed ids for new rows, derived from the name so they never change.
_NS = uuid.UUID("5f0c9c0e-3d1a-4f7e-9b2c-6a8d4e1f2b30")


def _id(name: str) -> uuid.UUID:
    return uuid.uuid5(_NS, name)


# (name, city, state, aliases)
CAMPUSES: list[tuple[str, str, str, list[str]]] = [
    (
        "Vellore Institute of Technology, Chennai",
        "Chennai",
        "Tamil Nadu",
        ["VIT Chennai"],
    ),
    ("VIT Bhopal University", "Bhopal", "Madhya Pradesh", ["VIT Bhopal"]),
    ("VIT-AP University", "Amaravati", "Andhra Pradesh", ["VIT AP", "VIT Amaravati"]),
    (
        "Birla Institute of Technology and Science, Pilani, Goa Campus",
        "Goa",
        "Goa",
        ["BITS Goa", "BITS Pilani Goa"],
    ),
    (
        "Birla Institute of Technology and Science, Pilani, Hyderabad Campus",
        "Hyderabad",
        "Telangana",
        ["BITS Hyderabad", "BITS Pilani Hyderabad"],
    ),
    (
        "Birla Institute of Technology and Science, Pilani, Mumbai Campus",
        "Mumbai",
        "Maharashtra",
        ["BITS Mumbai", "BITS Pilani Mumbai"],
    ),
]

# Short forms for existing rows, by exact name.
ALIASES: dict[str, list[str]] = {
    "Vellore Institute of Technology": ["VIT Vellore"],
    "Birla Institute of Technology and Science, Pilani": ["BITS Pilani"],
    "All India Institute of Medical Sciences, New Delhi": ["AIIMS", "AIIMS Delhi"],
    "Aligarh Muslim University": ["AMU"],
    "APJ Abdul Kalam Technological University": ["KTU"],
    "Banaras Hindu University": ["BHU"],
    "Cochin University of Science and Technology": ["CUSAT"],
    "Delhi Technological University": ["DTU", "DCE"],
    "Dr. A.P.J. Abdul Kalam Technical University": ["AKTU", "UPTU"],
    "Dr. Babasaheb Ambedkar Marathwada University": ["BAMU"],
    "Devi Ahilya Vishwavidyalaya": ["DAVV"],
    "English and Foreign Languages University": ["EFLU"],
    "GITAM University": ["GITAM"],
    "Guru Gobind Singh Indraprastha University": ["IPU", "GGSIPU"],
    "Indian Institute of Science": ["IISc"],
    "Indira Gandhi National Open University": ["IGNOU"],
    "Institute of Chemical Technology": ["ICT", "UDCT"],
    "Jamia Millia Islamia": ["JMI", "Jamia"],
    "Jawaharlal Nehru Technological University Hyderabad": ["JNTUH", "JNTU Hyderabad"],
    "Jawaharlal Nehru Technological University Kakinada": ["JNTUK", "JNTU Kakinada"],
    "Jawaharlal Nehru University": ["JNU"],
    "Kalinga Institute of Industrial Technology": ["KIIT"],
    "Koneru Lakshmaiah Education Foundation": ["KL University", "KLU", "KLEF"],
    "Lovely Professional University": ["LPU"],
    "Manipal Academy of Higher Education": [
        "MAHE",
        "Manipal University",
        "MIT Manipal",
    ],
    "Maulana Azad National Institute of Technology Bhopal": ["MANIT", "NIT Bhopal"],
    "Malaviya National Institute of Technology Jaipur": ["MNIT", "NIT Jaipur"],
    "Motilal Nehru National Institute of Technology Allahabad": [
        "MNNIT",
        "NIT Allahabad",
    ],
    "Dr B R Ambedkar National Institute of Technology Jalandhar": ["NIT Jalandhar"],
    "Maulana Azad National Urdu University": ["MANUU"],
    "Narsee Monjee Institute of Management Studies": ["NMIMS"],
    "National Institute of Technology Karnataka, Surathkal": ["NITK", "NIT Surathkal"],
    "National Institute of Technology Tiruchirappalli": ["NIT Trichy", "NITT"],
    "National Institute of Technology Calicut": ["NITC"],
    "National Law School of India University": ["NLSIU", "NLS Bangalore"],
    "National Law University Delhi": ["NLU Delhi", "NLUD"],
    "North-Eastern Hill University": ["NEHU"],
    "O.P. Jindal Global University": ["JGU", "Jindal"],
    "Pt. Ravishankar Shukla University": ["PRSU"],
    "Rashtrasant Tukadoji Maharaj Nagpur University": ["RTMNU", "Nagpur University"],
    "Sardar Vallabhbhai National Institute of Technology": ["SVNIT", "NIT Surat"],
    "Savitribai Phule Pune University": ["SPPU", "Pune University"],
    "Shanmugha Arts, Science, Technology and Research Academy": ["SASTRA"],
    "Shiv Nadar Institution of Eminence": ["SNU", "Shiv Nadar University"],
    "Siksha 'O' Anusandhan": ["SOA", "ITER"],
    "SRM Institute of Science and Technology": ["SRM", "SRMIST"],
    "Tata Institute of Social Sciences": ["TISS"],
    "Thapar Institute of Engineering and Technology": ["Thapar", "TIET"],
    "The Maharaja Sayajirao University of Baroda": ["MSU Baroda", "MSU"],
    "University of Delhi": ["DU", "Delhi University"],
    "University of Hyderabad": ["HCU", "UoH"],
    "University of Calcutta": ["CU", "Calcutta University"],
    "University of Mumbai": ["MU", "Mumbai University"],
    "University of Petroleum and Energy Studies": ["UPES"],
    "Visvesvaraya National Institute of Technology": ["VNIT", "NIT Nagpur"],
    "Visvesvaraya Technological University": ["VTU"],
    "Indian Institute of Technology (Indian School of Mines) Dhanbad": [
        "IIT ISM",
        "ISM Dhanbad",
    ],
    "Indian Institute of Technology (BHU) Varanasi": ["IIT BHU"],
    "Indian Institute of Technology Madras": ["IIT Chennai"],
    "Indian Institute of Technology Kharagpur": ["IIT KGP"],
    "Indian Institute of Technology Ropar": ["IIT Rupnagar"],
}

# Families whose short form is a prefix plus the place: "Indian Institute of
# Technology Bombay" -> "IIT Bombay". Initials alone give "IITB", not this.
PREFIXES = {
    "Indian Institute of Technology ": "IIT ",
    "Indian Institute of Management ": "IIM ",
    "Indian Institute of Science Education and Research ": "IISER ",
    "Indian Institute of Information Technology, ": "IIIT ",
    "International Institute of Information Technology, ": "IIIT ",
    "International Institute of Information Technology ": "IIIT ",
    "Indraprastha Institute of Information Technology ": "IIIT ",
    "National Institute of Technology ": "NIT ",
}


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "universities",
        sa.Column(
            "aliases",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'::text[]"),
            nullable=False,
        ),
        schema="app",
    )
    conn = op.get_bind()
    names = [r[0] for r in conn.execute(sa.text("SELECT name FROM app.universities"))]
    for name in names:
        aliases = list(ALIASES.get(name, []))
        for long, short in PREFIXES.items():
            if name.startswith(long):
                place = name[len(long) :].replace("(", "").replace(")", "").strip()
                aliases.insert(0, short + place.split(",")[0].strip())
        if aliases:
            conn.execute(
                sa.text("UPDATE app.universities SET aliases = :a WHERE name = :n"),
                {"a": aliases, "n": name},
            )
    for name, city, state, aliases in CAMPUSES:
        conn.execute(
            sa.text(
                "INSERT INTO app.universities (id, name, city, state, aliases) "
                "VALUES (:id, :name, :city, :state, :aliases) "
                "ON CONFLICT (name) DO NOTHING"
            ),
            {
                "id": _id(name),
                "name": name,
                "city": city,
                "state": state,
                "aliases": aliases,
            },
        )


def downgrade() -> None:
    """Downgrade schema."""
    conn = op.get_bind()
    conn.execute(
        sa.text(
            "DELETE FROM app.universities u WHERE u.id = ANY(:ids) AND NOT EXISTS "
            "(SELECT 1 FROM app.profiles p WHERE p.university_id = u.id)"
        ),
        {"ids": [_id(c[0]) for c in CAMPUSES]},
    )
    op.drop_column("universities", "aliases", schema="app")
