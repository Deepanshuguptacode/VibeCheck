"""
Model 1: Longitudinal Mood Trend Analyzer
-----------------------------------------
Input: 30-day sequence of daily mood scores
Processing: 7-day rolling average + linear regression + changepoint detection
Output: trend label + slope value + alert flag + volatility
"""

import numpy as np
from typing import List, Dict, Any
from datetime import datetime, timedelta


class MoodTrendAnalyzer:
    """Analyzes mood trends over a 30-day period"""

    def analyze(self, moods: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Analyze mood trend from mood history data.
        
        Args:
            moods: List of mood entries with 'score' and 'date' fields
            
        Returns:
            dict with trend_label, slope, volatility, alert_flag
        """
        if not moods or len(moods) < 3:
            return {
                "trend_label": "stable",
                "slope": 0.0,
                "volatility": 0.0,
                "alert_flag": False,
                "rolling_avg": [],
            }

        # Extract scores and dates
        scores = []
        dates = []
        for m in moods:
            try:
                score = float(m.get("score", 0))
                scores.append(score)
                date_str = m.get("date", "")
                if isinstance(date_str, str):
                    dates.append(datetime.fromisoformat(date_str.replace("Z", "+00:00")))
                else:
                    dates.append(date_str)
            except (ValueError, TypeError):
                continue

        if len(scores) < 3:
            return {
                "trend_label": "stable",
                "slope": 0.0,
                "volatility": 0.0,
                "alert_flag": False,
                "rolling_avg": [],
            }

        scores = np.array(scores)
        
        # 7-day rolling average (smooth noise)
        window_size = min(7, len(scores))
        rolling_avg = np.convolve(scores, np.ones(window_size) / window_size, mode="valid")

        # Linear regression on rolling average for slope
        x = np.arange(len(rolling_avg))
        if len(x) >= 2:
            slope, intercept = np.polyfit(x, rolling_avg, 1)
        else:
            slope = 0.0

        # Sentiment volatility (standard deviation)
        volatility = float(np.std(scores))

        # Changepoint detection (simplified PELT-like approach)
        # Look for sudden drops in the latter half compared to first half
        alert_flag = False
        if len(scores) >= 6:
            mid = len(scores) // 2
            first_half_avg = np.mean(scores[:mid])
            second_half_avg = np.mean(scores[mid:])
            drop = first_half_avg - second_half_avg
            
            # Alert if significant drop and recent trend is negative
            if drop > 0.3 and slope < -0.02:
                alert_flag = True

        # Classify trend
        trend_label = self._classify_trend(slope, volatility, alert_flag)

        return {
            "trend_label": trend_label,
            "slope": round(float(slope), 4),
            "volatility": round(volatility, 4),
            "alert_flag": alert_flag,
            "rolling_avg": rolling_avg.tolist(),
            "data_points": len(scores),
        }

    def _classify_trend(self, slope: float, volatility: float, alert: bool) -> str:
        """Classify mood trend based on slope and volatility"""
        if alert or slope < -0.05:
            return "rapid_decline"
        elif slope < -0.015:
            return "declining"
        elif slope > 0.015:
            return "improving"
        else:
            return "stable"
