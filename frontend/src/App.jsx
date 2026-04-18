import { useState, useCallback, useEffect, useRef } from "react";
import CareGraph from "./components/CareGraph";
import Dashboard from "./components/Dashboard";
import VoiceOrb from "./components/VoiceOrb";
import ChatInput from "./components/ChatInput";
import NodeDetail from "./components/NodeDetail";
import CostSummary from "./components/CostSummary";
import LandingPage from "./components/LandingPage";
import TabBar from "./components/TabBar";
import ComparePlans from "./components/ComparePlans";
import ChatHistory from "./components/ChatHistory";
import MessageList from "./components/MessageList";
import ErrorBoundary from "./components/ErrorBoundary";
import { useAuth } from "./contexts/AuthContext";
import useChatStorage from "./hooks/useChatStorage";
import useCarePathway from "./hooks/useCarePathway";
import useChatHandler from "./hooks/useChatHandler";
import exportChatPdf from "./utils/exportChatPdf";
import "./App.css";

function App() {
  const { user, loading, signOut } = useAuth();
  const [currentView, setCurrentView] = useState("landing");
  const [simulateView, setSimulateView] = useState("tree");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);

  // Wire up hooks with a ref to break the circular dependency
  const addMessageRef = useRef();
  const pathway = useCarePathway((...args) => addMessageRef.current?.(...args));

  const chatStorageHook = useChatStorage(user?.id);
  const { chatList, deleteChat, updateChat, getChat } = chatStorageHook;

  const chat = useChatHandler(pathway, chatStorageHook);
  addMessageRef.current = chat.addMessage;

  const {
    messages, isProcessing, currentChatId, messagesEndRef,
    skipAutoSave, handleInput, resetChat, restoreChat,
  } = chat;

  const {
    graph, baselineGraph, selectedNode, setSelectedNode,
    profile, interventions, symptomCandidates,
    handleSymptomToggle, handleAddIntervention, handlePlanSelect,
  } = pathway;

  // Navigate based on auth state
  useEffect(() => {
    if (!loading && user && currentView === "landing") {
      setCurrentView("simulate");
    }
    if (!loading && !user && currentView !== "landing") {
      setCurrentView("landing");
    }
  }, [user, loading, currentView]);

  // Auto-save current chat whenever state changes
  useEffect(() => {
    if (!user?.id || !currentChatId || skipAutoSave.current) return;
    if (messages.length === 0 && !profile) return;
    chatStorageHook.saveChat({
      id: currentChatId,
      createdAt: getChat(currentChatId)?.createdAt || Date.now(),
      messages,
      profile,
      graph,
      baselineGraph,
      interventions,
      pendingProfile: chat.pendingProfile,
    });
  }, [messages, profile, graph, baselineGraph, interventions, chat.pendingProfile, currentChatId, user?.id]);

  // Restore active chat on mount / login
  const restoredRef = useRef(false);
  useEffect(() => {
    if (!user?.id || restoredRef.current) return;
    if (chatStorageHook.activeChatId) {
      const stored = getChat(chatStorageHook.activeChatId);
      if (stored) {
        chat.restoreChat(chatStorageHook.activeChatId);
        setCurrentView("simulate");
      }
    }
    restoredRef.current = true;
  }, [user?.id, chatStorageHook.activeChatId]);

  const handleLogoClick = useCallback(() => {
    if (currentView !== "landing" && (profile || messages.length > 0)) {
      setShowLeaveModal(true);
    } else {
      setCurrentView("landing");
    }
  }, [currentView, profile, messages]);

  const handleLeaveConfirm = useCallback(() => {
    setShowLeaveModal(false);
    resetChat();
    setCurrentView("landing");
  }, [resetChat]);

  const handleDeleteChat = useCallback((chatId) => {
    deleteChat(chatId);
    if (chatId === currentChatId) {
      resetChat();
    }
  }, [deleteChat, currentChatId, resetChat]);

  const handleRestoreChat = useCallback((chatId) => {
    restoreChat(chatId);
    setHistoryOpen(false);
  }, [restoreChat]);

  const handleRenameChat = useCallback((chatId, name) => {
    updateChat(chatId, { customName: name });
  }, [updateChat]);

  const handlePinChat = useCallback((chatId) => {
    const stored = getChat(chatId);
    updateChat(chatId, { pinned: !stored?.pinned });
  }, [updateChat, getChat]);

  const handleExportActive = useCallback(() => {
    const stored = currentChatId ? getChat(currentChatId) : null;
    const chat = stored || {
      id: currentChatId || "session",
      messages,
      profile,
      graph,
      baselineGraph,
      interventions,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    exportChatPdf(chat);
  }, [currentChatId, getChat, messages, profile, graph, baselineGraph, interventions]);

  const canExportActive = Boolean(graph && graph.nodes?.length > 0);

  const onPlanSelect = useCallback((planResult) => {
    handlePlanSelect(planResult);
    setCurrentView("simulate");
  }, [handlePlanSelect]);

  // Loading state for initial auth check
  if (loading) {
    return (
      <div className="app">
        <div className="app-loading">
          <div className="app-loading-spinner" />
          <p>Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      {currentView !== "landing" && (
        <header className="app-header">
          <h1 className="logo-link" onClick={handleLogoClick}>
            lotus
            <svg className="logo-icon" width="36" height="36" viewBox="0 0 100 100" fill="none">
              <ellipse cx="50" cy="38" rx="10" ry="28" fill="#e8548e"/>
              <ellipse cx="50" cy="38" rx="10" ry="26" fill="#f472b6" transform="rotate(-25 50 55)"/>
              <ellipse cx="50" cy="38" rx="10" ry="26" fill="#f472b6" transform="rotate(25 50 55)"/>
              <ellipse cx="50" cy="40" rx="9" ry="24" fill="#f9a8c9" transform="rotate(-50 50 58)"/>
              <ellipse cx="50" cy="40" rx="9" ry="24" fill="#f9a8c9" transform="rotate(50 50 58)"/>
              <circle cx="50" cy="52" r="6" fill="#eab308"/>
              <circle cx="50" cy="52" r="3.5" fill="#fde68a"/>
            </svg>
          </h1>
          <div className="header-spacer" />
          <TabBar activeTab={currentView} onTabChange={setCurrentView} />
          {user && (
            <div className="user-menu">
              <img
                className="user-avatar"
                src={user.user_metadata?.avatar_url}
                alt=""
                referrerPolicy="no-referrer"
              />
              <button className="sign-out-btn" onClick={signOut}>
                Sign Out
              </button>
            </div>
          )}
        </header>
      )}

      {currentView === "landing" && (
        <LandingPage onGetStarted={() => setCurrentView("simulate")} />
      )}

      {currentView === "simulate" && user && (
        <main className="app-main">
          <ErrorBoundary fallbackMessage="The care graph encountered an error. Click 'Try Again' to reload it.">
            <div className="graph-panel">
              {selectedNode && (
                <NodeDetail node={selectedNode} onClose={() => setSelectedNode(null)} onAddIntervention={handleAddIntervention} activeInterventions={interventions} />
              )}
              <div className="graph-area">
                {graph && (
                  <div className="view-toggle">
                    <button
                      className={`view-toggle-btn${simulateView === "tree" ? " active" : ""}`}
                      onClick={() => setSimulateView("tree")}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="5" r="3" /><line x1="12" y1="8" x2="12" y2="14" /><line x1="12" y1="14" x2="6" y2="20" /><line x1="12" y1="14" x2="18" y2="20" />
                      </svg>
                      Visual
                    </button>
                    <button
                      className={`view-toggle-btn${simulateView === "dashboard" ? " active" : ""}`}
                      onClick={() => setSimulateView("dashboard")}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" />
                      </svg>
                      Dashboard
                    </button>
                  </div>
                )}
                {simulateView === "tree" ? (
                  <CareGraph graph={graph} onNodeSelect={setSelectedNode} />
                ) : (
                  <Dashboard graph={graph} comparisonGraph={baselineGraph} onNodeSelect={setSelectedNode} />
                )}
              </div>
            </div>
          </ErrorBoundary>

          <ErrorBoundary fallbackMessage="The side panel encountered an error. Click 'Try Again' to reload it.">
            <div className="side-panel">
              {graph && (
                <div className="side-section">
                  <CostSummary graph={graph} comparisonGraph={baselineGraph} selectedNode={selectedNode} />
                </div>
              )}

              <div className="side-section side-section-chat">
                <div className="section-header">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  <span>Conversation</span>
                  <div className="section-header-actions">
                    {chatList.length > 0 && (
                      <button
                        className={`chat-header-btn${historyOpen ? " active" : ""}`}
                        onClick={() => setHistoryOpen((o) => !o)}
                        title="View past conversations"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
                        </svg>
                        History
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`chat-header-chevron${historyOpen ? " open" : ""}`}>
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>
                    )}
                    {canExportActive && (
                      <button
                        className="chat-header-btn"
                        onClick={handleExportActive}
                        title="Export this conversation as a PDF"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                        Export
                      </button>
                    )}
                    {(profile || messages.length > 0) && (
                      <button className="chat-header-btn chat-header-btn-new" onClick={resetChat} title="Start a new conversation">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                        New
                      </button>
                    )}
                  </div>
                </div>
                {historyOpen && (
                  <ChatHistory
                    chatList={chatList}
                    activeChatId={currentChatId}
                    onSelect={handleRestoreChat}
                    onDelete={handleDeleteChat}
                    onRename={handleRenameChat}
                    onPin={handlePinChat}
                    onExport={exportChatPdf}
                  />
                )}
                <MessageList
                  ref={messagesEndRef}
                  messages={messages}
                  isProcessing={isProcessing}
                  symptomCandidates={symptomCandidates}
                  onSymptomToggle={handleSymptomToggle}
                  profile={profile}
                  onExampleClick={handleInput}
                />
                <div className="side-input">
                  <VoiceOrb onTranscript={handleInput} isProcessing={isProcessing} />
                  <ChatInput onSubmit={handleInput} isProcessing={isProcessing} />
                </div>
              </div>
            </div>
          </ErrorBoundary>
        </main>
      )}

      {currentView === "compare" && user && (
        <ComparePlans profile={profile} onSelectPlan={onPlanSelect} />
      )}

      {showLeaveModal && (
        <div className="modal-backdrop" onClick={() => setShowLeaveModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Leave this session?</h3>
            <p className="modal-text">
              Your current conversation is saved in history. You can pick it back up anytime from the chat history panel.
            </p>
            <div className="modal-actions">
              <button className="modal-btn modal-btn-secondary" onClick={() => setShowLeaveModal(false)}>
                Stay Here
              </button>
              <button className="modal-btn modal-btn-destructive" onClick={handleLeaveConfirm}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                Leave Session
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
