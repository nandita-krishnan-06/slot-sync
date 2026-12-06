from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="SlotSync API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["GET"],
    allow_credentials=False,
)


@app.get("/api/v1/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
