import { useState, useCallback } from "react";
import { generatePathway } from "../services/api";

export default function useCarePathway(onMessage) {
  const [graph, setGraph] = useState(null);
  const [baselineGraph, setBaselineGraph] = useState(null);
  const [selectedNode, setSelectedNode] = useState(null);
  const [profile, setProfile] = useState(null);
  const [interventions, setInterventions] = useState([]);
  const [symptomCandidates, setSymptomCandidates] = useState([]);

  const resetPathway = useCallback(() => {
    setGraph(null);
    setBaselineGraph(null);
    setSelectedNode(null);
    setProfile(null);
    setInterventions([]);
    setSymptomCandidates([]);
  }, []);

  const startNewProfile = useCallback(async (parsed) => {
    const symptom = parsed.symptom_conditions || [];
    const unmapped = parsed.unmapped_conditions || [];
    const scores = parsed.symptom_scores || {};
    const newProfile = {
      age: parsed.age || 45,
      sex: parsed.sex || "M",
      conditions: parsed.conditions || [],
      insurance_type: parsed.insurance_type || "PPO",
      deductible: 2000,
      coinsurance: 0.2,
      oop_max: 8000,
    };

    setInterventions([]);
    setSelectedNode(null);
    setSymptomCandidates([]);

    const hasConfirmedConditions = newProfile.conditions.length > 0;
    const hasSymptoms = symptom.length > 0 || unmapped.length > 0;

    if (!hasConfirmedConditions && hasSymptoms) {
      const candidates = [
        ...symptom.map((cond) => ({
          condition: cond,
          label: cond.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          score: scores[cond] || 0.4,
        })),
        ...unmapped.map((cond) => ({
          condition: cond,
          label: cond.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          score: 0.3,
          isUnmapped: true,
        })),
      ].sort((a, b) => b.score - a.score);

      const credible = candidates.filter((c) => c.score >= 0.4);
      if (credible.length === 0) {
        onMessage(
          "system",
          "Hmm, I wasn't able to recognize a health condition from that. Could you try describing what you're experiencing? For example:\n\n• \"I've been having chest pain and shortness of breath\"\n• \"Type 2 diabetes and high blood pressure\"\n• \"55-year-old female with asthma on a PPO plan\""
        );
        return;
      }

      setProfile(newProfile);
      setGraph(null);
      setBaselineGraph(null);
      setSymptomCandidates(credible);
      onMessage(
        "system",
        "Based on what you've described, here are some possible conditions I picked up on. Let me know which ones sound right and I'll build your care pathway from there."
      );
      return;
    }

    setProfile(newProfile);
    const pathway = await generatePathway(newProfile, [], 5, symptom, unmapped, scores);
    setGraph(pathway);
    setBaselineGraph(pathway);

    if (pathway.nodes.length === 0) {
      onMessage(
        "system",
        "I wasn't quite able to map that to specific conditions. Could you try being a bit more specific? For example:\n\n• \"I have diabetes and high blood pressure\"\n• \"I'm a 50-year-old woman with asthma\""
      );
    } else {
      let msg = `Great, I've put together your care pathway. I mapped ${pathway.nodes.length} health states, and your projected 5-year out-of-pocket cost comes to about $${Math.round(pathway.total_5yr_oop).toLocaleString()}.`;

      if (symptom.length > 0) {
        const sysCandidates = symptom
          .map((cond) => {
            const node = pathway.nodes.find((n) => n.id === `suspected_${cond}`);
            return {
              condition: cond,
              label: node?.label || cond,
              score: scores[cond] || 0.4,
              probability: node?.probability || 0,
            };
          })
          .sort((a, b) => b.score - a.score);
        setSymptomCandidates(sysCandidates);
        msg += "\n\nI also picked up on a few possible related conditions from your symptoms. Take a look below and let me know which ones apply.";
      }
      onMessage("system", msg);
    }
  }, [onMessage]);

  const handleSymptomToggle = useCallback(async (condition, confirmed) => {
    const label = condition.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const remaining = symptomCandidates.filter((c) => c.condition !== condition);
    setSymptomCandidates(remaining);

    if (confirmed && profile) {
      const updated = { ...profile, conditions: [...profile.conditions, condition] };
      setProfile(updated);
      onMessage("system", `Got it, adding ${label}. Let me build your care pathway...`);
      try {
        const pathway = await generatePathway(updated, interventions, 5);
        setGraph(pathway);
        setBaselineGraph(pathway);
        onMessage("system", `All set. I've mapped ${pathway.nodes.length} health states for you. Your projected 5-year out-of-pocket cost is $${Math.round(pathway.total_5yr_oop).toLocaleString()}.`);
      } catch (err) {
        onMessage("system", `Error: ${err.message}`);
      }
    } else {
      onMessage("system", `Okay, removed ${label}.`);
      if (remaining.length === 0 && !graph) {
        onMessage(
          "system",
          "No worries, none of those were a fit. Can you help me narrow things down?\n\nA few questions that would help:\n• Where exactly are you feeling this? (chest, back, joints, etc.)\n• How long has it been going on?\n• Are there any other symptoms you've noticed?\n\nThe more you can share, the more accurate I can be."
        );
      }
    }
  }, [profile, interventions, graph, symptomCandidates, onMessage]);

  const handleAddIntervention = useCallback(async (interventionKey, label) => {
    if (!profile || interventions.includes(interventionKey)) return;
    const newInterventions = [...interventions, interventionKey];
    setInterventions(newInterventions);
    try {
      const pathway = await generatePathway(profile, newInterventions, 5);
      setGraph(pathway);
      setSelectedNode((prev) => {
        if (!prev) return null;
        const updated = pathway.nodes.find((n) => n.id === prev.id);
        if (!updated) return prev;
        return {
          id: updated.id,
          label: updated.label,
          nodeType: updated.node_type,
          probability: updated.probability,
          annualCost: updated.annual_cost,
          oopEstimate: updated.oop_estimate,
          drugCost: updated.drug_cost || 0,
          year: updated.year,
        };
      });
      const savings = baselineGraph
        ? Math.round(baselineGraph.total_5yr_oop - pathway.total_5yr_oop)
        : 0;
      onMessage(
        "system",
        `I've added ${label} to your pathway.${savings > 0 ? ` That could save you about $${savings.toLocaleString()} over 5 years.` : ""} You should see the updated risk percentages on your graph now.`
      );
    } catch (err) {
      onMessage("system", `Error updating pathway: ${err.message}`);
    }
  }, [profile, interventions, baselineGraph, onMessage]);

  const handlePlanSelect = useCallback((planResult) => {
    if (!baselineGraph && graph) setBaselineGraph(graph);
    setGraph(planResult.graph);
    onMessage(
      "system",
      `I've applied the ${planResult.plan.plan_name} plan to your pathway. With a $${Math.round(planResult.plan.deductible).toLocaleString()} deductible and $${Math.round(planResult.plan.oop_max).toLocaleString()} out-of-pocket max, your projected 5-year cost comes to about $${Math.round(planResult.graph.total_5yr_oop).toLocaleString()}.`
    );
  }, [graph, baselineGraph, onMessage]);

  return {
    graph, setGraph,
    baselineGraph, setBaselineGraph,
    selectedNode, setSelectedNode,
    profile, setProfile,
    interventions, setInterventions,
    symptomCandidates,
    resetPathway,
    startNewProfile,
    handleSymptomToggle,
    handleAddIntervention,
    handlePlanSelect,
  };
}
