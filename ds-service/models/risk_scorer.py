"""
Model 4: Composite Risk Score Engine
--------------------------------------
The crown jewel of the DS layer.
Combines all individual model outputs into a single risk score (0-100).

Inputs:
  - Mood trend slope (weight: 35%)
  - Late night score (weight: 20%)
  - Isolation score (weight: 20%)
  - Sentiment volatility (weight: 15%)
  - Engagement drop (weight: 10%)

Output: 0-30 Low | 31-55 Medium | 56-80 High | 81-100 Critical
"""

import numpy as np
from typing import Dict, Any


class CompositeRiskScorer:
    """Calculates composite mental health risk score"""

    # Weights derived from college mental health research literature
    WEIGHTS = {
        "mood_slope": 0.35,
        "late_night": 0.20,
        "isolation": 0.20,
        "volatility": 0.15,
        "engagement": 0.10,
    }

    RISK_THRESHOLDS = {
        "low": (0, 30),
        "medium": (31, 55),
        "high": (56, 80),
        "critical": (81, 100),
    }

    def calculate(
        self,
        mood_slope: float = 0.0,
        late_night_score: float = 0.0,
        isolation_score: float = 0.0,
        sentiment_volatility: float = 0.0,
        engagement_drop: float = 0.0,
    ) -> Dict[str, Any]:
        """
        Calculate composite risk score.
        
        All individual scores are normalized to 0-1 range,
        then combined with weights and scaled to 0-100.
        
        Args:
            mood_slope: Linear regression slope of mood trend (negative = bad)
            late_night_score: Proportion of late nights (0-1)
            isolation_score: Social isolation score (0-1)
            sentiment_volatility: Std deviation of sentiment scores
            engagement_drop: Session frequency decline ratio (0-1)
            
        Returns:
            dict with risk_score, risk_level, component_scores
        """
        # Normalize mood slope to 0-1 risk (more negative = higher risk)
        # Typical slope range: -0.1 to +0.1
        mood_risk = self._sigmoid(-mood_slope * 20)  # Amplify slope signal
        
        # Late night is already 0-1
        late_night_risk = min(1.0, late_night_score)
        
        # Isolation is already 0-1
        isolation_risk = min(1.0, isolation_score)
        
        # Normalize volatility (typical range 0-0.5)
        volatility_risk = min(1.0, sentiment_volatility * 2)
        
        # Engagement drop is already 0-1
        engagement_risk = min(1.0, engagement_drop)

        # Weighted combination
        raw_score = (
            mood_risk * self.WEIGHTS["mood_slope"]
            + late_night_risk * self.WEIGHTS["late_night"]
            + isolation_risk * self.WEIGHTS["isolation"]
            + volatility_risk * self.WEIGHTS["volatility"]
            + engagement_risk * self.WEIGHTS["engagement"]
        )

        # Scale to 0-100 with sigmoid normalization
        risk_score = self._sigmoid(raw_score * 6 - 3) * 100

        # Temporal smoothing placeholder (would use previous score in production)
        risk_score = round(risk_score, 1)

        # Classify risk level
        risk_level = self._classify_risk(risk_score)

        return {
            "risk_score": risk_score,
            "risk_level": risk_level,
            "component_scores": {
                "mood_risk": round(mood_risk, 4),
                "late_night_risk": round(late_night_risk, 4),
                "isolation_risk": round(isolation_risk, 4),
                "volatility_risk": round(volatility_risk, 4),
                "engagement_risk": round(engagement_risk, 4),
            },
            "weights": self.WEIGHTS,
        }

    def _sigmoid(self, x: float) -> float:
        """Sigmoid function for normalization"""
        return 1.0 / (1.0 + np.exp(-x))

    def _classify_risk(self, score: float) -> str:
        """Classify numeric score into risk level"""
        for level, (low, high) in self.RISK_THRESHOLDS.items():
            if low <= score <= high:
                return level
        return "critical" if score > 80 else "low"
