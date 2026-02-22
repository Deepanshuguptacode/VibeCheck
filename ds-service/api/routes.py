"""
API Routes for DS Service
"""

import os
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional
import httpx

from models.mood_trend import MoodTrendAnalyzer
from models.sleep_pattern import SleepPatternClassifier
from models.isolation_scorer import SocialIsolationScorer
from models.risk_scorer import CompositeRiskScorer
from models.cohort_analysis import CohortAnalyzer

router = APIRouter()

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:5000")
DS_API_KEY = os.getenv("DS_API_KEY", "dev-key")

headers = {"x-ds-api-key": DS_API_KEY}


class RiskScoreResponse(BaseModel):
    userId: str
    riskScore: float
    riskLevel: str
    trendLabel: str
    sleepPattern: str


class PipelineResponse(BaseModel):
    status: str
    usersProcessed: int
    scores: List[RiskScoreResponse]


# ── Nightly Pipeline ──
@router.post("/pipeline/nightly", response_model=PipelineResponse)
async def run_nightly_pipeline():
    """
    Run the nightly data science pipeline:
    1. Fetch active users from backend
    2. For each user: compute mood trend, sleep pattern, isolation score
    3. Calculate composite risk score
    4. Write scores back to backend
    """
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            # Step 1: Get active users
            resp = await client.get(
                f"{BACKEND_URL}/api/v1/ds/active-users",
                headers=headers,
            )
            if resp.status_code != 200:
                raise HTTPException(500, "Failed to fetch active users from backend")
            
            users = resp.json().get("users", [])
            
            scores = []
            mood_analyzer = MoodTrendAnalyzer()
            sleep_classifier = SleepPatternClassifier()
            isolation_scorer = SocialIsolationScorer()
            risk_scorer = CompositeRiskScorer()

            for user in users:
                user_id = user["_id"]
                
                try:
                    # Step 2a: Get mood data
                    mood_resp = await client.get(
                        f"{BACKEND_URL}/api/v1/ds/users/{user_id}/mood-data?days=30",
                        headers=headers,
                    )
                    moods = mood_resp.json().get("moods", []) if mood_resp.status_code == 200 else []
                    
                    # Step 2b: Get timestamps for sleep analysis
                    ts_resp = await client.get(
                        f"{BACKEND_URL}/api/v1/ds/users/{user_id}/timestamps?days=14",
                        headers=headers,
                    )
                    timestamps = ts_resp.json().get("timestamps", []) if ts_resp.status_code == 200 else []
                    
                    # Step 2c: Get topics for isolation analysis
                    topics_resp = await client.get(
                        f"{BACKEND_URL}/api/v1/ds/users/{user_id}/topics?days=14",
                        headers=headers,
                    )
                    messages = topics_resp.json().get("messages", []) if topics_resp.status_code == 200 else []
                    
                    # Step 2d: Get session frequency
                    session_resp = await client.get(
                        f"{BACKEND_URL}/api/v1/ds/users/{user_id}/sessions?days=30",
                        headers=headers,
                    )
                    sessions = session_resp.json().get("sessions", []) if session_resp.status_code == 200 else []

                    # Step 3: Compute individual scores
                    mood_result = mood_analyzer.analyze(moods)
                    sleep_result = sleep_classifier.classify(timestamps)
                    isolation_result = isolation_scorer.score(messages, sessions)
                    
                    # Step 4: Composite risk score
                    risk_result = risk_scorer.calculate(
                        mood_slope=mood_result["slope"],
                        late_night_score=sleep_result["late_night_score"],
                        isolation_score=isolation_result["isolation_score"],
                        sentiment_volatility=mood_result.get("volatility", 0),
                        engagement_drop=isolation_result.get("engagement_drop", 0),
                    )

                    scores.append(RiskScoreResponse(
                        userId=user_id,
                        riskScore=risk_result["risk_score"],
                        riskLevel=risk_result["risk_level"],
                        trendLabel=mood_result["trend_label"],
                        sleepPattern=sleep_result["pattern_label"],
                    ))
                    
                except Exception as e:
                    print(f"⚠️ Error processing user {user_id}: {e}")
                    continue

            # Step 5: Write scores back
            if scores:
                score_data = [s.model_dump() for s in scores]
                await client.post(
                    f"{BACKEND_URL}/api/v1/ds/write-scores",
                    json={"scores": score_data},
                    headers=headers,
                )

            return PipelineResponse(
                status="completed",
                usersProcessed=len(scores),
                scores=scores,
            )

    except httpx.RequestError as e:
        raise HTTPException(500, f"Backend communication error: {str(e)}")


# ── Weekly Pipeline ──
@router.post("/pipeline/weekly")
async def run_weekly_pipeline():
    """
    Run the weekly cohort analysis pipeline:
    1. Cluster students by mood/topic embeddings
    2. Generate institutional insights
    """
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            # Get all active users and their data
            resp = await client.get(
                f"{BACKEND_URL}/api/v1/ds/active-users?days=7",
                headers=headers,
            )
            users = resp.json().get("users", [])
            
            if len(users) < 5:
                return {"status": "skipped", "reason": "Not enough active users for cohort analysis"}

            # Run cohort analysis
            analyzer = CohortAnalyzer()
            cohort_result = analyzer.analyze(users)

            # Write insights back
            await client.post(
                f"{BACKEND_URL}/api/v1/ds/write-insights",
                json=cohort_result,
                headers=headers,
            )

            return {"status": "completed", "clusters": len(cohort_result.get("clusters", []))}

    except Exception as e:
        raise HTTPException(500, f"Weekly pipeline error: {str(e)}")


# ── Individual Risk Score ──
@router.get("/risk-score/{user_id}")
async def get_risk_score(user_id: str):
    """Get or compute risk score for a single user"""
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            mood_resp = await client.get(
                f"{BACKEND_URL}/api/v1/ds/users/{user_id}/mood-data?days=30",
                headers=headers,
            )
            moods = mood_resp.json().get("moods", []) if mood_resp.status_code == 200 else []

            mood_analyzer = MoodTrendAnalyzer()
            result = mood_analyzer.analyze(moods)

            return {
                "userId": user_id,
                "trendLabel": result["trend_label"],
                "slope": result["slope"],
                "volatility": result.get("volatility", 0),
            }
    except Exception as e:
        raise HTTPException(500, str(e))
