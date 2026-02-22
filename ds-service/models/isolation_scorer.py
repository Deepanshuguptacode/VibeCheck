"""
Model 3: Social Isolation Scorer
----------------------------------
Input: Message topics + session frequency over 14-day window
Processing: Social topic proportion decline + session frequency correlation
Output: isolation_score (0-1) + trend direction + engagement_drop
"""

import numpy as np
from typing import List, Dict, Any
from datetime import datetime


SOCIAL_TOPICS = {"friends", "relationship", "hostel", "family"}


class SocialIsolationScorer:
    """Scores social isolation risk from conversation topics and session frequency"""

    def score(
        self,
        messages: List[Dict[str, Any]],
        sessions: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Calculate isolation score.
        
        Args:
            messages: List of messages with 'topics' and 'sentimentScore'
            sessions: List of daily session counts [{_id: date, messageCount: n}]
            
        Returns:
            dict with isolation_score, trend, engagement_drop, baseline_deviation
        """
        if not messages or len(messages) < 5:
            return {
                "isolation_score": 0.0,
                "trend": "stable",
                "engagement_drop": 0.0,
                "baseline_deviation": False,
                "social_topic_ratio": 0.0,
            }

        # Calculate social topic proportion over time windows
        mid = len(messages) // 2
        first_half = messages[:mid]
        second_half = messages[mid:]

        first_social_ratio = self._social_ratio(first_half)
        second_social_ratio = self._social_ratio(second_half)

        # Social topic decline
        social_decline = max(0, first_social_ratio - second_social_ratio)

        # Session frequency analysis
        engagement_drop = self._calculate_engagement_drop(sessions)

        # Baseline deviation: was the user previously social and now quiet?
        baseline_deviation = (
            first_social_ratio > 0.3 and second_social_ratio < 0.1
        )

        # Composite isolation score
        isolation_score = self._calculate_isolation_score(
            social_decline, engagement_drop, baseline_deviation
        )

        # Determine trend
        if social_decline > 0.2:
            trend = "declining"
        elif second_social_ratio > first_social_ratio + 0.1:
            trend = "improving"
        else:
            trend = "stable"

        return {
            "isolation_score": round(isolation_score, 4),
            "trend": trend,
            "engagement_drop": round(engagement_drop, 4),
            "baseline_deviation": baseline_deviation,
            "social_topic_ratio": round(second_social_ratio, 4),
        }

    def _social_ratio(self, messages: List[Dict]) -> float:
        """Calculate proportion of messages with social topics"""
        if not messages:
            return 0.0

        social_count = 0
        for msg in messages:
            topics = msg.get("topics", [])
            if any(t in SOCIAL_TOPICS for t in topics):
                social_count += 1

        return social_count / len(messages)

    def _calculate_engagement_drop(self, sessions: List[Dict]) -> float:
        """Calculate engagement drop from session frequency"""
        if not sessions or len(sessions) < 4:
            return 0.0

        counts = [s.get("messageCount", 0) for s in sessions]
        
        mid = len(counts) // 2
        first_avg = np.mean(counts[:mid]) if counts[:mid] else 0
        second_avg = np.mean(counts[mid:]) if counts[mid:] else 0

        if first_avg == 0:
            return 0.0

        drop = (first_avg - second_avg) / first_avg
        return max(0, min(1, drop))  # Clamp to 0-1

    def _calculate_isolation_score(
        self,
        social_decline: float,
        engagement_drop: float,
        baseline_deviation: bool,
    ) -> float:
        """
        Composite isolation score (0-1):
        - Social topic decline: 50% weight
        - Engagement drop: 30% weight
        - Baseline deviation bonus: 20%
        """
        score = (
            social_decline * 0.5
            + engagement_drop * 0.3
            + (0.2 if baseline_deviation else 0.0)
        )
        return min(1.0, max(0.0, score))
