"""Create app.universities (seeded, read-only at runtime) and app.profiles.

The university list is a hand-curated starter set of widely attended Indian
universities and institutes (Task 022a, decision D4). Anyone else enters a
custom university on their profile. Ids are fixed here so that later list
updates (new data migrations) never orphan a profile.

Revision ID: bbcc59b9ff97
Revises: 2346c8ce588a
Create Date: 2026-12-08 17:19:40.559839

"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "bbcc59b9ff97"
down_revision: str | Sequence[str] | None = "2346c8ce588a"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "universities",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("city", sa.Text(), nullable=True),
        sa.Column("state", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_universities")),
        sa.UniqueConstraint("name", name=op.f("uq_universities_name")),
        schema="app",
    )
    op.create_table(
        "profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("display_name", sa.Text(), nullable=False),
        sa.Column("username", sa.Text(), nullable=False),
        sa.Column("university_id", sa.Uuid(), nullable=True),
        sa.Column("custom_university", sa.Text(), nullable=True),
        sa.Column("degree", sa.Text(), nullable=True),
        sa.Column("department", sa.Text(), nullable=True),
        sa.Column("graduation_year", sa.SmallInteger(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "display_name = btrim(display_name) AND char_length(display_name) BETWEEN 1 AND 60 AND display_name !~ '[[:cntrl:]]' AND display_name IS NFC NORMALIZED",
            name=op.f("ck_profiles_display_name_valid"),
        ),
        sa.CheckConstraint(
            "username ~ '^[a-z][a-z0-9_]{2,23}$'",
            name=op.f("ck_profiles_username_format"),
        ),
        sa.CheckConstraint(
            "custom_university = btrim(custom_university) AND char_length(custom_university) BETWEEN 2 AND 120",
            name=op.f("ck_profiles_custom_university_valid"),
        ),
        sa.CheckConstraint(
            "degree = btrim(degree) AND char_length(degree) BETWEEN 1 AND 80",
            name=op.f("ck_profiles_degree_valid"),
        ),
        sa.CheckConstraint(
            "department = btrim(department) AND char_length(department) BETWEEN 1 AND 80",
            name=op.f("ck_profiles_department_valid"),
        ),
        sa.CheckConstraint(
            "graduation_year BETWEEN 2000 AND 2100",
            name=op.f("ck_profiles_graduation_year_range"),
        ),
        sa.CheckConstraint(
            "num_nonnulls(university_id, custom_university) = 1",
            name=op.f("ck_profiles_one_university"),
        ),
        sa.ForeignKeyConstraint(
            ["university_id"],
            ["app.universities.id"],
            name=op.f("fk_profiles_university_id_universities"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["app.users.id"],
            name=op.f("fk_profiles_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_profiles")),
        sa.UniqueConstraint("username", name=op.f("uq_profiles_username")),
        schema="app",
    )
    op.create_index(
        op.f("ix_app_profiles_university_id"),
        "profiles",
        ["university_id"],
        unique=False,
        schema="app",
    )

    # Default privileges give slotsync_app full row access to every new table.
    # The university list is reference data: the API may read it, never change
    # it. db/bootstrap/roles.sql repeats this revoke when it is rerun.
    op.execute("REVOKE INSERT, UPDATE, DELETE ON app.universities FROM slotsync_app")

    universities = sa.table(
        "universities",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.Text()),
        sa.column("city", sa.Text()),
        sa.column("state", sa.Text()),
        schema="app",
    )
    op.bulk_insert(
        universities,
        [
            {"id": uuid.UUID(id_), "name": name, "city": city, "state": state}
            for id_, name, city, state in UNIVERSITIES
        ],
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        op.f("ix_app_profiles_university_id"), table_name="profiles", schema="app"
    )
    op.drop_table("profiles", schema="app")
    op.drop_table("universities", schema="app")


# (id, name, city, state), sorted by name.
UNIVERSITIES: list[tuple[str, str, str, str]] = [
    (
        "1154df13-2f98-5a87-8f0e-74a390397903",
        "Acharya Nagarjuna University",
        "Guntur",
        "Andhra Pradesh",
    ),
    (
        "d8a3ef0b-6c4b-5c3c-b7a4-bdd1fa054887",
        "Aligarh Muslim University",
        "Aligarh",
        "Uttar Pradesh",
    ),
    (
        "bbf6d77e-c37c-5195-8a15-26dd6e159b27",
        "All India Institute of Medical Sciences, New Delhi",
        "New Delhi",
        "Delhi",
    ),
    (
        "3c7cd947-fe20-579b-a216-830f28b7198b",
        "Amity University",
        "Noida",
        "Uttar Pradesh",
    ),
    (
        "a1ad5ad5-7c39-5dc1-8015-9b2d9c2b268b",
        "Amrita Vishwa Vidyapeetham",
        "Coimbatore",
        "Tamil Nadu",
    ),
    (
        "9f288aa8-b720-5bf7-b084-6cc393c17558",
        "Andhra University",
        "Visakhapatnam",
        "Andhra Pradesh",
    ),
    (
        "d78f6493-12f5-5a47-be04-a2a6cedf06ea",
        "Anna University",
        "Chennai",
        "Tamil Nadu",
    ),
    (
        "140713e9-54ba-5eae-8f3e-16d2488c0ac3",
        "Annamalai University",
        "Chidambaram",
        "Tamil Nadu",
    ),
    (
        "4ad097b3-0162-52c8-9729-2544edcdc630",
        "APJ Abdul Kalam Technological University",
        "Thiruvananthapuram",
        "Kerala",
    ),
    ("0420b8d7-c2e1-5136-a4ca-b1360cbe6dfb", "Ashoka University", "Sonipat", "Haryana"),
    ("c1bfda24-3d03-54ce-8eb9-2f2efde2c0e9", "Assam University", "Silchar", "Assam"),
    (
        "f208d666-0a7e-57c0-b580-b581d916677c",
        "Babasaheb Bhimrao Ambedkar University",
        "Lucknow",
        "Uttar Pradesh",
    ),
    (
        "5ad74e19-1444-59ae-a185-561cf34702e2",
        "Banaras Hindu University",
        "Varanasi",
        "Uttar Pradesh",
    ),
    (
        "d29b448b-eb6e-51b3-8eb9-62798c32c7e6",
        "Banasthali Vidyapith",
        "Banasthali",
        "Rajasthan",
    ),
    (
        "2c8b856a-a4bd-5a82-89d0-8d9719b0651c",
        "Bangalore University",
        "Bengaluru",
        "Karnataka",
    ),
    (
        "b710a5cb-260e-5ff7-a265-8da9d4f7f394",
        "Barkatullah University",
        "Bhopal",
        "Madhya Pradesh",
    ),
    (
        "df639673-1c5b-5406-99b4-68795729d770",
        "Bharathiar University",
        "Coimbatore",
        "Tamil Nadu",
    ),
    (
        "f8ff2202-2a12-5de5-8a27-268a06799d5d",
        "Bharathidasan University",
        "Tiruchirappalli",
        "Tamil Nadu",
    ),
    (
        "27036073-78b0-5933-b679-5985ad20c9ff",
        "Bharati Vidyapeeth",
        "Pune",
        "Maharashtra",
    ),
    (
        "8a399d78-111b-57e9-968d-80bb6ee3bad3",
        "Birla Institute of Technology and Science, Pilani",
        "Pilani",
        "Rajasthan",
    ),
    (
        "d98dc67c-8c4d-5d78-910e-3442487ae5e1",
        "Central University of Haryana",
        "Mahendergarh",
        "Haryana",
    ),
    (
        "80787e07-f6a0-5a41-a7e6-f6e8d77440d0",
        "Central University of Himachal Pradesh",
        "Dharamshala",
        "Himachal Pradesh",
    ),
    (
        "85cb8734-bc30-5007-8f10-b8e3cfc4e530",
        "Central University of Jammu",
        "Jammu",
        "Jammu and Kashmir",
    ),
    (
        "f5f2485e-8c52-5270-a0bf-af0da75a1ca8",
        "Central University of Jharkhand",
        "Ranchi",
        "Jharkhand",
    ),
    (
        "c772cb37-c97d-58d9-aeec-d0e587164b43",
        "Central University of Karnataka",
        "Kalaburagi",
        "Karnataka",
    ),
    (
        "cd6450ff-fac7-5b50-8d35-3e743d7909b9",
        "Central University of Kashmir",
        "Ganderbal",
        "Jammu and Kashmir",
    ),
    (
        "cc9c97ae-1add-5bab-86b6-3d9a6d914e42",
        "Central University of Kerala",
        "Kasaragod",
        "Kerala",
    ),
    (
        "059638f8-1c37-50a2-b1fb-034e393953b3",
        "Central University of Odisha",
        "Koraput",
        "Odisha",
    ),
    (
        "aedc822d-92d0-521f-a76a-7f36e59933b0",
        "Central University of Punjab",
        "Bathinda",
        "Punjab",
    ),
    (
        "db0f9681-ff86-5c88-9a45-847e9d5fbdc8",
        "Central University of Rajasthan",
        "Ajmer",
        "Rajasthan",
    ),
    (
        "de8fbc97-8262-5085-86b4-8dd2e217784c",
        "Central University of South Bihar",
        "Gaya",
        "Bihar",
    ),
    (
        "df69b093-6b05-57aa-8302-bd07a95650e2",
        "Central University of Tamil Nadu",
        "Thiruvarur",
        "Tamil Nadu",
    ),
    (
        "84f03f85-5030-5f27-a98f-d3edabe3857c",
        "Chandigarh University",
        "Mohali",
        "Punjab",
    ),
    (
        "db391126-73be-5f09-8af8-d96cacb709da",
        "Chaudhary Charan Singh University",
        "Meerut",
        "Uttar Pradesh",
    ),
    (
        "aa60dbcf-dcc2-5e82-82fa-8df25867bc05",
        "Chhatrapati Shahu Ji Maharaj University",
        "Kanpur",
        "Uttar Pradesh",
    ),
    (
        "dff3011a-27e1-56af-b4fb-48b324dd4f37",
        "Christ University",
        "Bengaluru",
        "Karnataka",
    ),
    (
        "0bd3a929-aa4a-5ff5-a3a9-a03461f21f7e",
        "Cochin University of Science and Technology",
        "Kochi",
        "Kerala",
    ),
    (
        "db6f12f5-448c-51f4-99aa-770f895f5478",
        "Delhi Technological University",
        "New Delhi",
        "Delhi",
    ),
    (
        "4c6b634e-2eec-541c-befa-b66c808c086d",
        "Devi Ahilya Vishwavidyalaya",
        "Indore",
        "Madhya Pradesh",
    ),
    (
        "a211a0aa-0cdc-5e89-b55b-ec143e088991",
        "Dibrugarh University",
        "Dibrugarh",
        "Assam",
    ),
    (
        "7d8b8f48-c497-5a07-89e7-b4746675cc3f",
        "Dr B R Ambedkar National Institute of Technology Jalandhar",
        "Jalandhar",
        "Punjab",
    ),
    (
        "4155d157-7d52-58ec-8456-1962f9f4fcfd",
        "Dr. A.P.J. Abdul Kalam Technical University",
        "Lucknow",
        "Uttar Pradesh",
    ),
    (
        "d06b8f2c-8ddf-5549-9e2d-3e02accafceb",
        "Dr. Babasaheb Ambedkar Marathwada University",
        "Chhatrapati Sambhajinagar",
        "Maharashtra",
    ),
    (
        "609c2d72-eb61-5637-b4bd-ac94bdba8ae0",
        "Dr. D. Y. Patil Vidyapeeth",
        "Pune",
        "Maharashtra",
    ),
    (
        "c5df003c-033c-561e-a879-cf024eb98229",
        "Dr. Harisingh Gour Vishwavidyalaya",
        "Sagar",
        "Madhya Pradesh",
    ),
    (
        "c845e91d-d26a-5bef-9d79-c21b708220e2",
        "English and Foreign Languages University",
        "Hyderabad",
        "Telangana",
    ),
    (
        "9d5db1bb-acd3-5a31-8288-b383294cf27e",
        "Galgotias University",
        "Greater Noida",
        "Uttar Pradesh",
    ),
    ("41223686-d96c-58c7-aee0-3c2d737f0ea2", "Gauhati University", "Guwahati", "Assam"),
    (
        "eb2c0ac0-092d-5a9f-9acd-07877c98905f",
        "GITAM University",
        "Visakhapatnam",
        "Andhra Pradesh",
    ),
    ("e782c3a2-eae8-507c-8c74-1eafe6417e35", "Goa University", "Taleigao", "Goa"),
    (
        "e087d0a6-de8a-52bb-a0d9-db633f8b975a",
        "Graphic Era University",
        "Dehradun",
        "Uttarakhand",
    ),
    (
        "08415e71-65a5-51f7-81d5-115f256eee77",
        "Gujarat Technological University",
        "Ahmedabad",
        "Gujarat",
    ),
    (
        "f0b7313c-9309-5fa1-90ec-a599cbfa1008",
        "Gujarat University",
        "Ahmedabad",
        "Gujarat",
    ),
    (
        "2a513d83-7ce6-5ef3-b808-6f9337f91747",
        "Guru Ghasidas Vishwavidyalaya",
        "Bilaspur",
        "Chhattisgarh",
    ),
    (
        "281f0949-3d1f-50ef-a752-bcb163a4b4f2",
        "Guru Gobind Singh Indraprastha University",
        "New Delhi",
        "Delhi",
    ),
    (
        "12f478e1-e3dc-5115-b1d6-900bae6f47d6",
        "Guru Nanak Dev University",
        "Amritsar",
        "Punjab",
    ),
    (
        "cd44a3cc-5742-5d3f-ad3e-bfb125e4e9c1",
        "Hemvati Nandan Bahuguna Garhwal University",
        "Srinagar",
        "Uttarakhand",
    ),
    (
        "2f0ae2b4-5b38-5e02-a31c-f746f8fe21af",
        "Himachal Pradesh University",
        "Shimla",
        "Himachal Pradesh",
    ),
    (
        "277678f2-c0c6-5bf9-83b5-738b5fd75066",
        "Hindustan Institute of Technology and Science",
        "Chennai",
        "Tamil Nadu",
    ),
    (
        "d36c79db-c729-516a-8947-bad9a40094f7",
        "Indian Institute of Information Technology, Allahabad",
        "Prayagraj",
        "Uttar Pradesh",
    ),
    (
        "bfa12b1e-5b14-5772-9f15-3e75f3224967",
        "Indian Institute of Management Ahmedabad",
        "Ahmedabad",
        "Gujarat",
    ),
    (
        "46b48b72-c189-57c9-bc45-5fb9174c21ba",
        "Indian Institute of Management Bangalore",
        "Bengaluru",
        "Karnataka",
    ),
    (
        "3938fd10-8833-5291-8837-9b2c6b5e17f8",
        "Indian Institute of Management Calcutta",
        "Kolkata",
        "West Bengal",
    ),
    (
        "aa73def2-10a9-5222-8db1-b96df44eb241",
        "Indian Institute of Science",
        "Bengaluru",
        "Karnataka",
    ),
    (
        "e978bbdc-1278-5ec7-9b6b-62cce8f8d1f1",
        "Indian Institute of Science Education and Research Bhopal",
        "Bhopal",
        "Madhya Pradesh",
    ),
    (
        "ee7af674-df53-5779-8317-6d2a689d6a51",
        "Indian Institute of Science Education and Research Kolkata",
        "Mohanpur",
        "West Bengal",
    ),
    (
        "94992d18-9345-5478-a517-2b4883870a3e",
        "Indian Institute of Science Education and Research Mohali",
        "Mohali",
        "Punjab",
    ),
    (
        "37b2e5ea-445b-50b4-ac53-0904cef47a74",
        "Indian Institute of Science Education and Research Pune",
        "Pune",
        "Maharashtra",
    ),
    (
        "44e0d55a-5d2d-5728-bc45-52b5043bca67",
        "Indian Institute of Science Education and Research Thiruvananthapuram",
        "Thiruvananthapuram",
        "Kerala",
    ),
    (
        "cb1f2534-78b5-55b7-b443-ab660097d06c",
        "Indian Institute of Technology (BHU) Varanasi",
        "Varanasi",
        "Uttar Pradesh",
    ),
    (
        "4c9085cd-7179-5acc-b9d7-1e6eada29179",
        "Indian Institute of Technology (Indian School of Mines) Dhanbad",
        "Dhanbad",
        "Jharkhand",
    ),
    (
        "60bc0e87-d7d7-52d6-8629-4aa6d66f501a",
        "Indian Institute of Technology Bhilai",
        "Bhilai",
        "Chhattisgarh",
    ),
    (
        "266b28f0-224f-5b7e-9b9d-a28c4d361530",
        "Indian Institute of Technology Bhubaneswar",
        "Bhubaneswar",
        "Odisha",
    ),
    (
        "e1845615-a9fa-595d-a81c-c42fb51930b3",
        "Indian Institute of Technology Bombay",
        "Mumbai",
        "Maharashtra",
    ),
    (
        "943f4dd9-2b43-5f31-9fed-03fd3aaa7bfd",
        "Indian Institute of Technology Delhi",
        "New Delhi",
        "Delhi",
    ),
    (
        "d1cbabc8-6eba-5fab-90ed-b7b78565fbd1",
        "Indian Institute of Technology Dharwad",
        "Dharwad",
        "Karnataka",
    ),
    (
        "550566e1-3a17-58d1-91c6-d755362a2b9e",
        "Indian Institute of Technology Gandhinagar",
        "Gandhinagar",
        "Gujarat",
    ),
    (
        "4b4e1fd0-b502-59bb-8367-ffe12beae88c",
        "Indian Institute of Technology Goa",
        "Ponda",
        "Goa",
    ),
    (
        "f769d240-fa91-5463-a023-bd6cad79978d",
        "Indian Institute of Technology Guwahati",
        "Guwahati",
        "Assam",
    ),
    (
        "13f6cb8b-8060-59ae-8ab9-6d96b2bf2d7a",
        "Indian Institute of Technology Hyderabad",
        "Sangareddy",
        "Telangana",
    ),
    (
        "4542f0c9-c79b-5442-ad05-d72716186ed1",
        "Indian Institute of Technology Indore",
        "Indore",
        "Madhya Pradesh",
    ),
    (
        "4fc259f0-78dd-5d6e-bce8-d5eb5f21b02c",
        "Indian Institute of Technology Jammu",
        "Jammu",
        "Jammu and Kashmir",
    ),
    (
        "c4f21f11-2e9d-56c4-acc8-f2b1a0d89073",
        "Indian Institute of Technology Jodhpur",
        "Jodhpur",
        "Rajasthan",
    ),
    (
        "41795225-118c-5d32-8f9a-ddd44e1abbf0",
        "Indian Institute of Technology Kanpur",
        "Kanpur",
        "Uttar Pradesh",
    ),
    (
        "0afe7b38-7cd4-5c2c-83cb-7d5e2ed2359f",
        "Indian Institute of Technology Kharagpur",
        "Kharagpur",
        "West Bengal",
    ),
    (
        "e187d55e-f9cd-5406-8d06-76fd2f6ee1a2",
        "Indian Institute of Technology Madras",
        "Chennai",
        "Tamil Nadu",
    ),
    (
        "3e1da22b-77de-565e-adb0-d05bcb326a6b",
        "Indian Institute of Technology Mandi",
        "Mandi",
        "Himachal Pradesh",
    ),
    (
        "ff75e3e1-1358-5385-824c-f0c9743deae8",
        "Indian Institute of Technology Palakkad",
        "Palakkad",
        "Kerala",
    ),
    (
        "feb0fc43-10ae-54d2-b039-9f6451e17b7f",
        "Indian Institute of Technology Patna",
        "Patna",
        "Bihar",
    ),
    (
        "34e0dbfc-4435-5ce6-b9bc-6d0b5524a5d8",
        "Indian Institute of Technology Roorkee",
        "Roorkee",
        "Uttarakhand",
    ),
    (
        "7befbdc1-918f-57b9-8e00-67d898be7d27",
        "Indian Institute of Technology Ropar",
        "Rupnagar",
        "Punjab",
    ),
    (
        "4af96448-3db3-5d15-992a-48adf9dde54f",
        "Indian Institute of Technology Tirupati",
        "Tirupati",
        "Andhra Pradesh",
    ),
    (
        "c3b0648f-b439-5f21-9335-360146af30a3",
        "Indira Gandhi National Open University",
        "New Delhi",
        "Delhi",
    ),
    (
        "b247314d-6103-5e99-8c46-a5913f969a5f",
        "Indraprastha Institute of Information Technology Delhi",
        "New Delhi",
        "Delhi",
    ),
    (
        "eb1bc61b-9281-58c7-8223-c7e6e5f8b7d5",
        "Institute of Chemical Technology",
        "Mumbai",
        "Maharashtra",
    ),
    (
        "07278edd-16d7-5b81-8edc-b04702b2b057",
        "International Institute of Information Technology Bangalore",
        "Bengaluru",
        "Karnataka",
    ),
    (
        "efb799b9-7ffc-5af0-b0cb-8943f79de822",
        "International Institute of Information Technology, Hyderabad",
        "Hyderabad",
        "Telangana",
    ),
    (
        "ae174234-92e7-51ba-8f54-728bee3050bb",
        "Jadavpur University",
        "Kolkata",
        "West Bengal",
    ),
    (
        "16d9d5a2-bc3c-5a2f-9e31-7df9b84a2296",
        "Jain University",
        "Bengaluru",
        "Karnataka",
    ),
    ("0179b052-6848-52d9-a0e0-7df11539d015", "Jamia Hamdard", "New Delhi", "Delhi"),
    (
        "63a3ffc1-32e8-5731-81df-3410ef3c2286",
        "Jamia Millia Islamia",
        "New Delhi",
        "Delhi",
    ),
    (
        "6b6d268d-de3e-529b-86e7-b673f1e3bae8",
        "Jawaharlal Nehru Technological University Hyderabad",
        "Hyderabad",
        "Telangana",
    ),
    (
        "b3c5963f-6861-5553-9ad6-bfe53500b713",
        "Jawaharlal Nehru Technological University Kakinada",
        "Kakinada",
        "Andhra Pradesh",
    ),
    (
        "97a624a7-5965-5e7f-bb26-684b26cbccb7",
        "Jawaharlal Nehru University",
        "New Delhi",
        "Delhi",
    ),
    (
        "e9bdcdfe-45e5-5b35-9cdd-a7ff47364d25",
        "Kakatiya University",
        "Warangal",
        "Telangana",
    ),
    (
        "528f0a29-84ad-54e4-a97b-5316039833ef",
        "Kalinga Institute of Industrial Technology",
        "Bhubaneswar",
        "Odisha",
    ),
    (
        "67be228a-1b9f-54b0-af36-31ad88f4c7ea",
        "Karnatak University",
        "Dharwad",
        "Karnataka",
    ),
    (
        "500c3216-8e10-55ea-a83e-ef47e8bdbee5",
        "Koneru Lakshmaiah Education Foundation",
        "Vaddeswaram",
        "Andhra Pradesh",
    ),
    (
        "6306adb2-10c2-5975-9681-edf7d6d27483",
        "Kurukshetra University",
        "Kurukshetra",
        "Haryana",
    ),
    (
        "eeb223f9-c34f-53d6-b4e0-fd7bf38b0fcc",
        "Lovely Professional University",
        "Phagwara",
        "Punjab",
    ),
    (
        "a8650a43-04d8-5c3d-8de8-159495d75111",
        "Madurai Kamaraj University",
        "Madurai",
        "Tamil Nadu",
    ),
    (
        "52991455-77e1-5b55-9e81-fe82ae1f9e1a",
        "Maharshi Dayanand University",
        "Rohtak",
        "Haryana",
    ),
    (
        "a8788c44-f53c-5cd9-a9f3-6f9cb3687487",
        "Mahatma Gandhi Antarrashtriya Hindi Vishwavidyalaya",
        "Wardha",
        "Maharashtra",
    ),
    (
        "764740ee-1c47-5969-abc7-bd3883427dab",
        "Mahatma Gandhi University",
        "Kottayam",
        "Kerala",
    ),
    (
        "1a43c10b-b0f8-570c-83c8-f78a78cf1bb7",
        "Malaviya National Institute of Technology Jaipur",
        "Jaipur",
        "Rajasthan",
    ),
    (
        "34b76bd3-f602-50ad-83f3-dee813a526dc",
        "Mangalore University",
        "Mangaluru",
        "Karnataka",
    ),
    (
        "3c150efc-7cdc-54c3-9d50-a045e15a6c0d",
        "Manipal Academy of Higher Education",
        "Manipal",
        "Karnataka",
    ),
    ("5b19170c-c834-5df8-a7a2-383e203c2a6a", "Manipur University", "Imphal", "Manipur"),
    (
        "4e0c46be-4b6b-59f9-a1f2-f11e1e954ca0",
        "Maulana Azad National Institute of Technology Bhopal",
        "Bhopal",
        "Madhya Pradesh",
    ),
    (
        "5c9bf7c6-b027-5a09-8c59-35938b2e03b2",
        "Maulana Azad National Urdu University",
        "Hyderabad",
        "Telangana",
    ),
    (
        "9599f2ed-0049-5657-92cb-74b4811736fc",
        "MIT World Peace University",
        "Pune",
        "Maharashtra",
    ),
    ("30dc5e7e-366e-5b44-af5a-3c2d4cd17817", "Mizoram University", "Aizawl", "Mizoram"),
    (
        "4f31d777-b025-5a82-93fe-c7858cca758d",
        "Mohanlal Sukhadia University",
        "Udaipur",
        "Rajasthan",
    ),
    (
        "5e6e97da-1630-54ec-ac0a-3b243b893970",
        "Motilal Nehru National Institute of Technology Allahabad",
        "Prayagraj",
        "Uttar Pradesh",
    ),
    (
        "8b21e7e4-ad6d-5e7f-8ed1-4d5799df396a",
        "Nagaland University",
        "Lumami",
        "Nagaland",
    ),
    (
        "775bb68c-e42f-50ec-99c0-05a1d5b1b81a",
        "NALSAR University of Law",
        "Hyderabad",
        "Telangana",
    ),
    (
        "d75cc2c4-0ac0-59ca-b917-330929c69eb7",
        "Narsee Monjee Institute of Management Studies",
        "Mumbai",
        "Maharashtra",
    ),
    (
        "3b37e88b-3f01-5d7f-8bfd-6f2479a61d10",
        "National Institute of Technology Calicut",
        "Kozhikode",
        "Kerala",
    ),
    (
        "1d9eace0-1864-5bb4-aab9-53d2d3c366b7",
        "National Institute of Technology Durgapur",
        "Durgapur",
        "West Bengal",
    ),
    (
        "52621b7b-b57a-56b5-8276-52763a2b33cc",
        "National Institute of Technology Karnataka, Surathkal",
        "Mangaluru",
        "Karnataka",
    ),
    (
        "137dbb41-28f7-5032-8364-fa6c77e06883",
        "National Institute of Technology Kurukshetra",
        "Kurukshetra",
        "Haryana",
    ),
    (
        "35dbad16-7d35-5704-b715-e24e01781c62",
        "National Institute of Technology Rourkela",
        "Rourkela",
        "Odisha",
    ),
    (
        "e015da79-3a32-5985-9c72-1eff4da659e5",
        "National Institute of Technology Tiruchirappalli",
        "Tiruchirappalli",
        "Tamil Nadu",
    ),
    (
        "0d100904-c8a6-571d-a5e1-e3de684b4e63",
        "National Institute of Technology Warangal",
        "Warangal",
        "Telangana",
    ),
    (
        "d553fe0e-f260-560f-b61c-b3617e5c8400",
        "National Law School of India University",
        "Bengaluru",
        "Karnataka",
    ),
    (
        "bc77ea96-2828-5ddc-9b4e-994721ca0529",
        "National Law University Delhi",
        "New Delhi",
        "Delhi",
    ),
    (
        "7fcc6ca7-6cd3-5a85-9aee-ca1ae54de6ba",
        "Nirma University",
        "Ahmedabad",
        "Gujarat",
    ),
    (
        "fd09eca5-426e-53ac-ac6b-3da8efb5ef1b",
        "North-Eastern Hill University",
        "Shillong",
        "Meghalaya",
    ),
    (
        "eda027fc-84ad-5d4e-802e-604180c2d301",
        "O.P. Jindal Global University",
        "Sonipat",
        "Haryana",
    ),
    (
        "80a049f9-2aa9-5bf5-8552-2963fedf5228",
        "Osmania University",
        "Hyderabad",
        "Telangana",
    ),
    (
        "ee5e28be-0ed3-5e1a-8c07-3d4ed689cdbc",
        "Panjab University",
        "Chandigarh",
        "Chandigarh",
    ),
    ("1656ba56-ebeb-56cf-ab6c-a08583d72e01", "Patna University", "Patna", "Bihar"),
    (
        "8df466f5-8d3c-55b8-a697-5ca91ec6c517",
        "PES University",
        "Bengaluru",
        "Karnataka",
    ),
    (
        "b703d3cf-fb82-51ea-a801-164fc90402a3",
        "Pondicherry University",
        "Puducherry",
        "Puducherry",
    ),
    (
        "2641f740-5276-5f5e-b462-428b41b19493",
        "Presidency University",
        "Kolkata",
        "West Bengal",
    ),
    (
        "3e8e6103-731d-51fe-8acf-1e3c397e51aa",
        "Pt. Ravishankar Shukla University",
        "Raipur",
        "Chhattisgarh",
    ),
    ("3a3eb34e-3630-5ecf-a5d2-a54537cb1a9d", "Punjabi University", "Patiala", "Punjab"),
    (
        "86c6af70-36fb-5f17-8332-d59807927802",
        "Rajasthan Technical University",
        "Kota",
        "Rajasthan",
    ),
    (
        "18ec589e-5bd8-5522-abb1-26cb1ed35bc7",
        "Rajiv Gandhi University",
        "Itanagar",
        "Arunachal Pradesh",
    ),
    (
        "8becb61c-0b10-5f1a-a1ce-4f0eeab82a45",
        "Ranchi University",
        "Ranchi",
        "Jharkhand",
    ),
    (
        "f22a7e2f-4121-5fae-8ea3-70103e611f03",
        "Rashtrasant Tukadoji Maharaj Nagpur University",
        "Nagpur",
        "Maharashtra",
    ),
    (
        "1f81f66b-f5a0-504f-945a-0ea6edefae8e",
        "Sardar Patel University",
        "Vallabh Vidyanagar",
        "Gujarat",
    ),
    (
        "7838b9d6-5f00-52ea-a382-c7e148fd27bb",
        "Sardar Vallabhbhai National Institute of Technology",
        "Surat",
        "Gujarat",
    ),
    (
        "bd277432-999e-56ed-96cd-3a8ec46268cd",
        "Sathyabama Institute of Science and Technology",
        "Chennai",
        "Tamil Nadu",
    ),
    (
        "a12ac8c4-ca83-5f2f-ad9f-0592ffc2a66f",
        "Savitribai Phule Pune University",
        "Pune",
        "Maharashtra",
    ),
    (
        "8c5af5cf-f328-588e-bacc-0ac9ccabf8b1",
        "Shanmugha Arts, Science, Technology and Research Academy",
        "Thanjavur",
        "Tamil Nadu",
    ),
    (
        "15bc54d6-c9b5-5489-ab00-a1c5ca65a626",
        "Sharda University",
        "Greater Noida",
        "Uttar Pradesh",
    ),
    (
        "6ae3f118-d96a-5dc2-958b-a4ce14b1c6ed",
        "Shiv Nadar Institution of Eminence",
        "Greater Noida",
        "Uttar Pradesh",
    ),
    (
        "831553a3-eb82-5d1d-8c79-9c4e1bc34659",
        "Shivaji University",
        "Kolhapur",
        "Maharashtra",
    ),
    ("c98890ed-49e4-5433-b894-935aeea40a89", "Sikkim University", "Gangtok", "Sikkim"),
    (
        "ab5d4344-6a4c-50da-a284-8e854ee25dfd",
        "Siksha 'O' Anusandhan",
        "Bhubaneswar",
        "Odisha",
    ),
    (
        "9fc05bbf-1f5a-5cdb-9bf1-aeb0a6d7c2a4",
        "SNDT Women's University",
        "Mumbai",
        "Maharashtra",
    ),
    (
        "72c7b97e-c490-55f5-bdb8-429a00006799",
        "Sri Venkateswara University",
        "Tirupati",
        "Andhra Pradesh",
    ),
    (
        "5491c232-39a0-5b02-9ad6-9cdd07269ace",
        "SRM Institute of Science and Technology",
        "Chennai",
        "Tamil Nadu",
    ),
    (
        "575d8fb0-94ee-5660-9802-25c737b469b0",
        "Symbiosis International University",
        "Pune",
        "Maharashtra",
    ),
    (
        "f77cac48-062c-53f9-9a1e-94ecaf52fe87",
        "Tata Institute of Social Sciences",
        "Mumbai",
        "Maharashtra",
    ),
    ("ee94e4cc-a6db-54f7-b144-68f569eac899", "Tezpur University", "Tezpur", "Assam"),
    (
        "862e3be1-2870-5ec2-b1a1-a7144681bec3",
        "Thapar Institute of Engineering and Technology",
        "Patiala",
        "Punjab",
    ),
    (
        "8ad124f8-b2e7-5dec-b4d1-45d9226fcdd9",
        "The Maharaja Sayajirao University of Baroda",
        "Vadodara",
        "Gujarat",
    ),
    (
        "448130e7-87a3-55c0-bf57-93133b77531a",
        "Tripura University",
        "Agartala",
        "Tripura",
    ),
    (
        "1a19a3f6-0573-50dd-8953-b456fcc3677f",
        "University of Allahabad",
        "Prayagraj",
        "Uttar Pradesh",
    ),
    (
        "321ca7e6-0de7-58a0-accc-97376080208f",
        "University of Calcutta",
        "Kolkata",
        "West Bengal",
    ),
    (
        "6f348a2e-efc0-5648-b66d-411ef0f99f11",
        "University of Calicut",
        "Malappuram",
        "Kerala",
    ),
    (
        "6d98aa49-836c-5037-b121-acc9363b7fe9",
        "University of Delhi",
        "New Delhi",
        "Delhi",
    ),
    (
        "854cb55c-75d4-5517-8de6-6e11204d45b3",
        "University of Hyderabad",
        "Hyderabad",
        "Telangana",
    ),
    (
        "e8b53cff-c724-53d0-9585-03816e71a163",
        "University of Jammu",
        "Jammu",
        "Jammu and Kashmir",
    ),
    (
        "76428808-3d01-5a8f-8342-f5d83489d575",
        "University of Kashmir",
        "Srinagar",
        "Jammu and Kashmir",
    ),
    (
        "fddecdc4-f7a0-5806-a154-1bbf01963ced",
        "University of Kerala",
        "Thiruvananthapuram",
        "Kerala",
    ),
    (
        "b0ed45fa-aac3-5821-956d-11827454805b",
        "University of Lucknow",
        "Lucknow",
        "Uttar Pradesh",
    ),
    (
        "17adf292-8ac9-50b8-b6f7-da38467e2eb1",
        "University of Madras",
        "Chennai",
        "Tamil Nadu",
    ),
    (
        "4abcc385-2fc1-5af2-88cc-c7918b55fd8f",
        "University of Mumbai",
        "Mumbai",
        "Maharashtra",
    ),
    (
        "32d31f70-750e-5f18-962b-21a3a43335b7",
        "University of Mysore",
        "Mysuru",
        "Karnataka",
    ),
    (
        "3030d3c5-c56e-512d-8613-5b4d939ce45f",
        "University of Petroleum and Energy Studies",
        "Dehradun",
        "Uttarakhand",
    ),
    (
        "c5841666-478b-5c1b-954f-85bcc64d601e",
        "University of Rajasthan",
        "Jaipur",
        "Rajasthan",
    ),
    (
        "cf7f81bd-1826-54ea-a2f6-e7d64d327a8a",
        "Utkal University",
        "Bhubaneswar",
        "Odisha",
    ),
    (
        "7b9fb62d-0cfd-5bf8-a265-c2a726f5d2ec",
        "Vellore Institute of Technology",
        "Vellore",
        "Tamil Nadu",
    ),
    (
        "0ec9ebd6-4d08-5093-898e-c08dba4b6273",
        "Visva-Bharati",
        "Santiniketan",
        "West Bengal",
    ),
    (
        "5d13e5c8-3b3b-5568-a8cc-19222df27be2",
        "Visvesvaraya National Institute of Technology",
        "Nagpur",
        "Maharashtra",
    ),
    (
        "4032b53f-7d02-5483-b0c1-b51461ca08f1",
        "Visvesvaraya Technological University",
        "Belagavi",
        "Karnataka",
    ),
]
