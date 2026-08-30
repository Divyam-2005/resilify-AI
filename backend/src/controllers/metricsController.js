import Incident from "../models/Incident.js";

export const getSystemMetrics = async (req, res) => {
    try {
        const totalIncidents = await Incident.countDocuments();
        const resolvedIncidents = await Incident.countDocuments({ status: "RESOLVED" });
        const openIncidents = await Incident.countDocuments({ status: "OPEN" });
        const investigatingIncidents = await Incident.countDocuments({ status: "INVESTIGATING" });

        // Calculate resolution rate
        const resolutionRate = totalIncidents > 0
            ? ((resolvedIncidents / totalIncidents) * 100).toFixed(1)
            : 0;

        // Aggregate average confidence score across processed incidents
        const confidenceStats = await Incident.aggregate([
            { $match: { confidenceScore: { $ne: null } } },
            { $group: { _id: null, avgConfidence: { $avg: "$confidenceScore" } } }
        ]);

        const avgConfidence = confidenceStats.length > 0
            ? confidenceStats[0].avgConfidence.toFixed(2)
            : 0;

        return res.status(200).json({
            success: true,
            metrics: {
                totalIncidents,
                resolvedIncidents,
                openIncidents,
                investigatingIncidents,
                resolutionRate: `${resolutionRate}%`,
                avgConfidenceScore: Number(avgConfidence),
                systemStatus: "HEALTHY",
                timestamp: new Date().toISOString()
            }
        });
    } catch (error) {
        console.error("Error fetching telemetry metrics:", error);
        return res.status(500).json({ success: false, message: "Server Error fetching metrics" });
    }
};