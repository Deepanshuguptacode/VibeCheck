"""
Model 5: Institutional Cohort Analysis
-----------------------------------------
Anonymized student clustering using DBSCAN on risk/mood features.
No individual data exposed — only cluster-level statistics.
"""

import numpy as np
from typing import List, Dict, Any
from datetime import datetime

try:
    from sklearn.cluster import DBSCAN
    from sklearn.preprocessing import StandardScaler
except ImportError:
    DBSCAN = None
    StandardScaler = None


class CohortAnalyzer:
    """Performs anonymized cohort clustering for institutional insights"""

    def analyze(self, users: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Cluster users by risk/mood features for institutional-level insights.
        
        Args:
            users: List of user dicts with riskScore, trendLabel, sleepPattern, semester
            
        Returns:
            dict with clusters, avgRiskScore, dominantStressors, etc.
        """
        if not users or len(users) < 5:
            return self._empty_result()

        # Extract features for clustering
        features, valid_users = self._extract_features(users)
        
        if len(features) < 5:
            return self._empty_result()

        # Cluster using DBSCAN (no need to specify k)
        clusters = self._cluster(features, valid_users)

        # Calculate overall stats
        all_risk_scores = [u.get("riskScore", 0) for u in valid_users]
        avg_risk = float(np.mean(all_risk_scores)) if all_risk_scores else 0

        # Determine dominant stressors
        stressor_map = {
            "declining": "mood_deterioration",
            "rapid_decline": "acute_distress",
            "consistent_late": "sleep_deprivation",
            "irregular": "irregular_routine",
        }
        
        stressors = []
        for user in valid_users:
            trend = user.get("trendLabel", "stable")
            sleep = user.get("sleepPattern", "unknown")
            if trend in stressor_map:
                stressors.append(stressor_map[trend])
            if sleep in stressor_map:
                stressors.append(stressor_map[sleep])

        # Count stressor frequency
        stressor_counts = {}
        for s in stressors:
            stressor_counts[s] = stressor_counts.get(s, 0) + 1
        
        dominant_stressors = sorted(
            stressor_counts.keys(),
            key=lambda x: stressor_counts[x],
            reverse=True,
        )[:5]

        return {
            "collegeId": "default",
            "weekOf": datetime.now().isoformat(),
            "clusterCount": len(clusters),
            "clusters": clusters,
            "avgRiskScore": round(avg_risk, 2),
            "dominantStressors": dominant_stressors,
            "totalActiveUsers": len(valid_users),
            "crisisCount": sum(1 for u in valid_users if u.get("riskLevel") == "critical"),
            "flowDistribution": {
                "movie": 0,
                "friends": 0,
                "exam": 0,
                "latenight": 0,
            },
        }

    def _extract_features(self, users: List[Dict]) -> tuple:
        """Extract numerical features from user data"""
        features = []
        valid_users = []
        
        # Encode categorical features
        trend_encoding = {
            "improving": 0.0,
            "stable": 0.3,
            "declining": 0.7,
            "rapid_decline": 1.0,
        }
        
        sleep_encoding = {
            "healthy": 0.0,
            "unknown": 0.3,
            "irregular": 0.6,
            "consistent_late": 1.0,
        }

        for user in users:
            try:
                risk_score = float(user.get("riskScore", 0))
                trend = trend_encoding.get(user.get("trendLabel", "stable"), 0.3)
                sleep = sleep_encoding.get(user.get("sleepPattern", "unknown"), 0.3)
                semester = float(user.get("semester", 1)) / 10.0  # Normalize

                features.append([risk_score / 100.0, trend, sleep, semester])
                valid_users.append(user)
            except (ValueError, TypeError):
                continue

        return np.array(features) if features else np.array([]), valid_users

    def _cluster(self, features: np.ndarray, users: List[Dict]) -> List[Dict]:
        """Run DBSCAN clustering"""
        if DBSCAN is None or len(features) < 5:
            # Fallback: simple threshold-based grouping
            return self._simple_cluster(users)

        try:
            # Standardize features
            scaler = StandardScaler()
            scaled = scaler.fit_transform(features)

            # DBSCAN — eps and min_samples tuned for small datasets
            dbscan = DBSCAN(eps=0.8, min_samples=2)
            labels = dbscan.fit_predict(scaled)

            # Build cluster summaries
            clusters = []
            unique_labels = set(labels)
            
            for label in unique_labels:
                if label == -1:
                    continue  # Skip noise points
                    
                mask = labels == label
                cluster_users = [u for u, m in zip(users, mask) if m]
                cluster_features = features[mask]
                
                risk_scores = [u.get("riskScore", 0) for u in cluster_users]
                
                # Determine dominant stressor for this cluster
                trend_counts = {}
                for u in cluster_users:
                    t = u.get("trendLabel", "stable")
                    trend_counts[t] = trend_counts.get(t, 0) + 1
                
                dominant = max(trend_counts, key=trend_counts.get) if trend_counts else "stable"
                
                stressor_map = {
                    "declining": "Gradual mood decline",
                    "rapid_decline": "Acute distress / rapid deterioration",
                    "stable": "Generally stable",
                    "improving": "Positive recovery trend",
                }

                clusters.append({
                    "clusterId": int(label),
                    "size": len(cluster_users),
                    "avgRiskScore": round(float(np.mean(risk_scores)), 2),
                    "dominantStressor": stressor_map.get(dominant, dominant),
                    "description": f"Cluster of {len(cluster_users)} students — {stressor_map.get(dominant, dominant)}",
                    "sentimentAvg": round(float(np.mean(cluster_features[:, 1])), 4),
                })

            return sorted(clusters, key=lambda c: c["avgRiskScore"], reverse=True)

        except Exception as e:
            print(f"⚠️ DBSCAN clustering failed: {e}")
            return self._simple_cluster(users)

    def _simple_cluster(self, users: List[Dict]) -> List[Dict]:
        """Fallback: group users by risk level"""
        groups = {}
        for user in users:
            level = user.get("riskLevel", "low")
            if level not in groups:
                groups[level] = []
            groups[level].append(user)

        clusters = []
        for idx, (level, group_users) in enumerate(groups.items()):
            risk_scores = [u.get("riskScore", 0) for u in group_users]
            clusters.append({
                "clusterId": idx,
                "size": len(group_users),
                "avgRiskScore": round(float(np.mean(risk_scores)), 2) if risk_scores else 0,
                "dominantStressor": f"{level} risk group",
                "description": f"{len(group_users)} students in {level} risk category",
                "sentimentAvg": 0.0,
            })

        return clusters

    def _empty_result(self) -> Dict:
        return {
            "collegeId": "default",
            "weekOf": datetime.now().isoformat(),
            "clusterCount": 0,
            "clusters": [],
            "avgRiskScore": 0,
            "dominantStressors": [],
            "totalActiveUsers": 0,
            "crisisCount": 0,
            "flowDistribution": {"movie": 0, "friends": 0, "exam": 0, "latenight": 0},
        }
