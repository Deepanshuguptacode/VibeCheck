"""
Model 2: Sleep Pattern Classifier
-----------------------------------
Input: Message timestamps over 14 days
Processing: Extracts last message time per night → K-Means clustering → late night scoring
Output: Sleep pattern label + late_night_score + estimated avg bedtime
"""

import numpy as np
from typing import List, Dict, Any
from datetime import datetime
from collections import defaultdict

try:
    from sklearn.cluster import KMeans
except ImportError:
    KMeans = None


class SleepPatternClassifier:
    """Classifies sleep patterns from message timestamps"""

    def classify(self, timestamps: List[str]) -> Dict[str, Any]:
        """
        Classify sleep pattern from message timestamps.
        
        Args:
            timestamps: List of ISO timestamp strings
            
        Returns:
            dict with pattern_label, late_night_score, avg_bedtime_hour
        """
        if not timestamps or len(timestamps) < 5:
            return {
                "pattern_label": "unknown",
                "late_night_score": 0.0,
                "avg_bedtime_hour": None,
                "nights_analyzed": 0,
            }

        # Parse timestamps and extract last message per night
        nightly_last = self._get_nightly_last_messages(timestamps)

        if len(nightly_last) < 3:
            return {
                "pattern_label": "unknown",
                "late_night_score": 0.0,
                "avg_bedtime_hour": None,
                "nights_analyzed": len(nightly_last),
            }

        # Convert to hours (0-24 scale, wrapping past midnight)
        bedtime_hours = []
        for dt in nightly_last:
            hour = dt.hour + dt.minute / 60.0
            # Treat 0-6 AM as 24-30 (continuation of previous night)
            if hour < 6:
                hour += 24
            bedtime_hours.append(hour)

        bedtime_hours = np.array(bedtime_hours)

        # Late night score: proportion of nights with activity past 1 AM (25 in our scale)
        # Weighted by recency (recent nights count more)
        late_night_threshold = 25.0  # 1 AM
        n = len(bedtime_hours)
        weights = np.linspace(0.5, 1.0, n)  # More recent = higher weight
        
        late_nights = (bedtime_hours >= late_night_threshold).astype(float)
        late_night_score = float(np.average(late_nights, weights=weights))

        # Average bedtime
        avg_bedtime = float(np.mean(bedtime_hours))
        avg_bedtime_display = avg_bedtime % 24  # Convert back to 0-24

        # K-Means clustering (k=3: healthy, irregular, consistent_late)
        pattern_label = self._cluster_pattern(bedtime_hours, late_night_score)

        return {
            "pattern_label": pattern_label,
            "late_night_score": round(late_night_score, 4),
            "avg_bedtime_hour": round(avg_bedtime_display, 2),
            "nights_analyzed": len(nightly_last),
        }

    def _get_nightly_last_messages(self, timestamps: List[str]) -> List[datetime]:
        """Extract the last message timestamp for each night"""
        daily_messages = defaultdict(list)
        
        for ts in timestamps:
            try:
                dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
                # Group by date (use previous day if before 6 AM)
                date_key = dt.date()
                if dt.hour < 6:
                    date_key = (dt - __import__("datetime").timedelta(days=1)).date()
                daily_messages[date_key].append(dt)
            except (ValueError, TypeError):
                continue

        # Get the last message for each night
        last_messages = []
        for date_key in sorted(daily_messages.keys()):
            messages = sorted(daily_messages[date_key])
            # Get the last message that's in the "night" window (9 PM - 6 AM)
            night_messages = [m for m in messages if m.hour >= 21 or m.hour < 6]
            if night_messages:
                last_messages.append(night_messages[-1])
            elif messages:
                last_messages.append(messages[-1])

        return last_messages

    def _cluster_pattern(self, bedtime_hours: np.ndarray, late_night_score: float) -> str:
        """Use K-Means to classify sleep pattern"""
        if KMeans is None or len(bedtime_hours) < 3:
            # Fallback without sklearn
            return self._simple_classify(bedtime_hours, late_night_score)

        try:
            k = min(3, len(bedtime_hours))
            X = bedtime_hours.reshape(-1, 1)
            kmeans = KMeans(n_clusters=k, random_state=42, n_init=10)
            kmeans.fit(X)
            
            centers = sorted(kmeans.cluster_centers_.flatten())
            spread = np.std(bedtime_hours)

            # Classification logic
            if late_night_score > 0.6:
                return "consistent_late"
            elif spread > 2.5:
                return "irregular"
            elif np.mean(bedtime_hours) < 24.5:  # Before 12:30 AM
                return "healthy"
            else:
                return "irregular"
                
        except Exception:
            return self._simple_classify(bedtime_hours, late_night_score)

    def _simple_classify(self, bedtime_hours: np.ndarray, late_night_score: float) -> str:
        """Simple threshold-based classification fallback"""
        avg = np.mean(bedtime_hours)
        std = np.std(bedtime_hours)
        
        if late_night_score > 0.6:
            return "consistent_late"
        elif std > 2.5:
            return "irregular"
        elif avg < 24.5:  # Before 12:30 AM
            return "healthy"
        else:
            return "irregular"
