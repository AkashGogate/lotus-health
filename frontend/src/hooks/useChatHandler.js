import { useState, useCallback, useEffect, useRef } from "react";
import { parseProfile, parseScenario, chatAboutHealth } from "../services/api";
import { generatePathway } from "../services/api";

function buildGraphSummary(graph) {
  if (!graph) return {};
  return {
    total_5yr_cost: graph.total_5yr_cost,
    total_5yr_oop: graph.total_5yr_oop,
    conditions: graph.nodes
      .filter((n) => n.node_type === "current")
      .map((n) => n.label),
    top_risks: graph.nodes
      .filter((n) => n.node_type === "future" || n.node_type === "high_cost")
      .sort((a, b) => b.probability - a.probability)
      .slice(0, 5)
      .map((n) => ({
        label: n.label,
        probability: n.probability,
        annual_cost: n.annual_cost,
      })),
    interventions: graph.nodes
      .filter((n) => n.node_type === "intervention")
      .map((n) => n.label),
  };
}

export default function useChatHandler(pathway, chatStorage) {
  const [messages, setMessages] = useState([]);
  const [pendingProfile, setPendingProfile] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentChatId, setCurrentChatId] = useState(null);
  const messagesEndRef = useRef(null);
  const skipAutoSave = useRef(false);

  const { profile, graph, baselineGraph, interventions, setInterventions, setGraph, setProfile, setBaselineGraph, startNewProfile } = pathway;
  const { saveChat, getChat, setActiveChatId } = chatStorage;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isProcessing]);

  const addMessage = useCallback((role, text) => {
    if (!currentChatId) {
      setCurrentChatId("chat_" + Date.now());
    }
    setMessages((prev) => [...prev, { role, text }]);
  }, [currentChatId]);

  const resetChat = useCallback(() => {
    pathway.resetPathway();
    setMessages([]);
    setPendingProfile(null);
    setIsProcessing(false);
    setCurrentChatId(null);
    setActiveChatId(null);
  }, [pathway, setActiveChatId]);

  const restoreChat = useCallback((chatId) => {
    const chat = getChat(chatId);
    if (!chat) return;
    skipAutoSave.current = true;
    setMessages(chat.messages || []);
    pathway.setProfile(chat.profile || null);
    pathway.setGraph(chat.graph || null);
    pathway.setBaselineGraph(chat.baselineGraph || null);
    pathway.setInterventions(chat.interventions || []);
    setPendingProfile(chat.pendingProfile || null);
    setCurrentChatId(chatId);
    setActiveChatId(chatId);
    pathway.setSelectedNode(null);
    setIsProcessing(false);
    setTimeout(() => { skipAutoSave.current = false; }, 0);
  }, [getChat, setActiveChatId, pathway]);

  const handleInput = useCallback(async (text) => {
    addMessage("user", text);
    setIsProcessing(true);

    try {
      if (pendingProfile) {
        const lower = text.toLowerCase().trim();
        const isYes = /^(y|yes|yeah|yep|sure|ok|okay|yea|start new)/.test(lower);
        const saved = pendingProfile;
        setPendingProfile(null);

        if (isYes) {
          setMessages([{ role: "system", text: "Starting a new session..." }]);
          await startNewProfile(saved);
        } else {
          addMessage("system", "Okay, keeping your current profile.");
        }
        setIsProcessing(false);
        return;
      }

      const needsProfile = !profile || (!graph && profile.conditions.length === 0);
      if (needsProfile) {
        const parsed = await parseProfile(text);
        if (parsed.error) {
          addMessage("system", parsed.error);
          setIsProcessing(false);
          return;
        }
        if (parsed.off_topic) {
          addMessage("system", "I didn't quite catch a health condition there. Try telling me about any symptoms or diagnoses you have. For example:\n\n• \"I've been having chest pain and shortness of breath\"\n• \"Type 2 diabetes and high blood pressure\"\n• \"55-year-old female with asthma on a PPO plan\"");
          setIsProcessing(false);
          return;
        }
        await startNewProfile(parsed);
      } else {
        const scenario = await parseScenario(text, profile.conditions);

        if (scenario.intent === "add_intervention" && scenario.interventions?.length) {
          const newInterventions = [...new Set([...interventions, ...scenario.interventions])];
          setInterventions(newInterventions);
          const pathway_result = await generatePathway(profile, newInterventions, 5);
          setGraph(pathway_result);
          const savings = baselineGraph
            ? Math.round(baselineGraph.total_5yr_oop - pathway_result.total_5yr_oop)
            : 0;
          addMessage(
            "system",
            `I've updated your pathway to include ${scenario.interventions.join(", ")}.${savings > 0 ? ` That could save you about $${savings.toLocaleString()} over 5 years.` : ""}`
          );
        } else {
          const parsed = await parseProfile(text);
          if (!parsed.off_topic && !parsed.error && parsed.conditions?.length) {
            const existing = new Set(profile.conditions);
            const newConditions = parsed.conditions.filter((c) => !existing.has(c));

            // Explicit "start over" language — offer a fresh session instead of merging.
            const wantsNew = /\b(new patient|start over|different person|someone else|fresh (start|session)|reset|new profile|new person)\b/i.test(
              text,
            );

            if (newConditions.length === 0) {
              // Nothing new — fall through to conversational reply.
              const graphSummary = buildGraphSummary(graph);
              const response = await chatAboutHealth(text, profile, graphSummary, messages);
              addMessage("system", response);
            } else if (wantsNew) {
              setPendingProfile(parsed);
              addMessage(
                "system",
                `Sounds like you want to start over (${parsed.age || "unknown age"}, ${parsed.conditions.join(", ")}). Confirm and I'll spin up a fresh session?`,
              );
            } else {
              // Default: merge new conditions into the existing profile and regenerate.
              const pretty = newConditions
                .map((c) =>
                  c
                    .replace(/_/g, " ")
                    .replace(/\b\w/g, (l) => l.toUpperCase()),
                )
                .join(", ");
              addMessage("system", `Got it — adding ${pretty} to your pathway…`);

              const updated = {
                ...profile,
                conditions: [...profile.conditions, ...newConditions],
              };
              setProfile(updated);

              // Recompute baseline (no interventions) so intervention savings stay meaningful.
              const newBaseline = await generatePathway(updated, [], 5);
              setBaselineGraph(newBaseline);

              const nextGraph =
                interventions.length > 0
                  ? await generatePathway(updated, interventions, 5)
                  : newBaseline;
              setGraph(nextGraph);

              addMessage(
                "system",
                `Updated. Your pathway now includes ${updated.conditions.length} condition${updated.conditions.length === 1 ? "" : "s"}. Projected 5-year out-of-pocket is about $${Math.round(nextGraph.total_5yr_oop).toLocaleString()}.`,
              );
            }
          } else {
            const graphSummary = buildGraphSummary(graph);
            const response = await chatAboutHealth(text, profile, graphSummary, messages);
            addMessage("system", response);
          }
        }
      }
    } catch (err) {
      addMessage("system", `Error: ${err.message}`);
    }

    setIsProcessing(false);
  }, [profile, interventions, baselineGraph, pendingProfile, startNewProfile, graph, messages, addMessage, setInterventions, setGraph, setProfile, setBaselineGraph]);

  return {
    messages, setMessages,
    pendingProfile, setPendingProfile,
    isProcessing, setIsProcessing,
    currentChatId, setCurrentChatId,
    messagesEndRef,
    skipAutoSave,
    addMessage,
    resetChat,
    restoreChat,
    handleInput,
  };
}
