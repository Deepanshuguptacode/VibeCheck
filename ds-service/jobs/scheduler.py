"""
APScheduler Jobs — Nightly and Weekly batch triggers
These run within the DS service itself as backup triggers
(primary triggers come from the Node.js cron jobs)
"""

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
import httpx
import os

scheduler = AsyncIOScheduler()
BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:5000")


async def nightly_self_trigger():
    """Self-trigger nightly pipeline at 11:30 PM IST"""
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post("http://localhost:8000/api/v1/pipeline/nightly")
            print(f"📊 Self-triggered nightly pipeline: {resp.status_code}")
    except Exception as e:
        print(f"⚠️ Nightly self-trigger failed: {e}")


async def weekly_self_trigger():
    """Self-trigger weekly pipeline on Sundays at 8 AM IST"""
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post("http://localhost:8000/api/v1/pipeline/weekly")
            print(f"📋 Self-triggered weekly pipeline: {resp.status_code}")
    except Exception as e:
        print(f"⚠️ Weekly self-trigger failed: {e}")


def start_scheduler():
    """Start the APScheduler with cron jobs"""
    # Nightly at 11:30 PM IST
    scheduler.add_job(
        nightly_self_trigger,
        CronTrigger(hour=23, minute=30, timezone="Asia/Kolkata"),
        id="nightly_pipeline",
        replace_existing=True,
    )

    # Weekly on Sundays at 8 AM IST
    scheduler.add_job(
        weekly_self_trigger,
        CronTrigger(day_of_week="sun", hour=8, minute=0, timezone="Asia/Kolkata"),
        id="weekly_pipeline",
        replace_existing=True,
    )

    scheduler.start()
    print("✅ APScheduler started (nightly: 11:30 PM IST, weekly: Sun 8 AM IST)")


def shutdown_scheduler():
    """Gracefully shutdown scheduler"""
    if scheduler.running:
        scheduler.shutdown(wait=False)
        print("🛑 APScheduler stopped")
