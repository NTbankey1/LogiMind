# src/logimind/backend/main.py
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api import router as api_router
from .config import DATA_REAL_WORLD_DIRS, DATA_SAMPLES_DIR, get_db_path
from .db import init_db

DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173,http://127.0.0.1:5173,"
    "http://localhost:4173,http://127.0.0.1:4173"
)


def get_cors_origins() -> list[str]:
    raw = os.getenv("LOGIMIND_CORS_ORIGINS", DEFAULT_CORS_ORIGINS)
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db(get_db_path(), DATA_SAMPLES_DIR, extra_dataset_dirs=DATA_REAL_WORLD_DIRS)
    yield


app = FastAPI(title="LogiMind Backend API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)