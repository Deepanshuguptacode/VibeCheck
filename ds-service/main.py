"""
VibeCheck Data Science Microservice
FastAPI application for behavioral pattern analysis
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from contextlib import asynccontextmanager

from api.routes import router as api_router
from jobs.scheduler import start_scheduler, shutdown_scheduler

load_dotenv()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown events"""
    print("[DS] VibeCheck DS Service starting...")
    start_scheduler()
    print("[DS] DS Service ready")
    yield
    shutdown_scheduler()
    print("[DS] DS Service stopped")


app = FastAPI(
    title="VibeCheck DS Service",
    description="Data Science microservice for behavioral pattern analysis",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routes
app.include_router(api_router, prefix="/api/v1")


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "service": "vibecheck-ds",
    }
