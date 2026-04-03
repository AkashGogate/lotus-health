import { forwardRef } from "react";

const UserIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z" />
  </svg>
);

const SystemIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
  </svg>
);

const MessageList = forwardRef(function MessageList(
  { messages, isProcessing, symptomCandidates, onSymptomToggle, profile, onExampleClick },
  ref
) {
  return (
    <div className="messages">
      {messages.length === 0 && !isProcessing && (
        <div className="messages-empty">
          <p>Describe your health profile below to get started.</p>
          {!profile && (
            <div className="example-profiles">
              <span className="example-profiles-label">Try an example:</span>
              {[
                "55yo female with Type 2 diabetes and obesity on a PPO plan",
                "32yo male with asthma and anxiety on an HMO plan",
                "68yo female with hypertension, high cholesterol, and arthritis",
              ].map((ex) => (
                <button
                  key={ex}
                  className="example-profile-btn"
                  onClick={() => onExampleClick(ex)}
                >
                  {ex}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {messages.map((msg, i) => (
        <div key={i} className={`message ${msg.role}`}>
          <div className="message-avatar">
            {msg.role === "user" ? <UserIcon /> : <SystemIcon />}
          </div>
          <div className="message-content">{msg.text}</div>
        </div>
      ))}

      {symptomCandidates.length > 0 && !isProcessing && (
        <div className="symptom-candidates">
          <p className="symptom-candidates-label">Do any of these sound right?</p>
          <div className="symptom-candidates-list">
            {symptomCandidates.map((c) => (
              <div key={c.condition} className="symptom-candidate-chip">
                <div className="symptom-candidate-info">
                  <span className="symptom-candidate-name">{c.label}</span>
                  <span className="symptom-candidate-score">{Math.round(c.score * 100)}% match</span>
                </div>
                <div className="symptom-candidate-actions">
                  <button
                    className="symptom-candidate-btn confirm"
                    onClick={() => onSymptomToggle(c.condition, true)}
                    title="Confirm this condition"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                  </button>
                  <button
                    className="symptom-candidate-btn dismiss"
                    onClick={() => onSymptomToggle(c.condition, false)}
                    title="Dismiss"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {isProcessing && (
        <div className="message system">
          <div className="message-avatar">
            <SystemIcon />
          </div>
          <div className="message-content">
            <span className="typing-indicator">
              <span></span><span></span><span></span>
            </span>
          </div>
        </div>
      )}

      <div ref={ref} />
    </div>
  );
});

export default MessageList;
