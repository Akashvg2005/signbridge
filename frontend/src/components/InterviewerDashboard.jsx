import React, { useState, useEffect } from 'react';
import {
  Briefcase,
  Plus,
  X,
  Calendar,
  Clock,
  Video,
  FileText,
  Trash2,
  AlertCircle,
  Key,
  Users,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import { interviewsApi, usersApi, authApi } from '../api';

export default function InterviewerDashboard({ user, onJoinInterview, onViewResults }) {
  const [profile, setProfile] = useState(null);
  const [interviews, setInterviews] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modal / Form state for Scheduling New Interview (FR-04, FR-05)
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [candidateSearch, setCandidateSearch] = useState('');
  const [scheduledStart, setScheduledStart] = useState('');
  const [duration, setDuration] = useState(45);
  const [notes, setNotes] = useState('');
  const [questionList, setQuestionList] = useState([
    'Tell me about your background and experience with frontend and ML systems.',
    'How do you approach debugging real-time video streaming latency?',
  ]);
  const [newQuestionInput, setNewQuestionInput] = useState('');
  const [formError, setFormError] = useState(null);
  const [scheduleSuccessMsg, setScheduleSuccessMsg] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadDashboardData();
  }, [user]);

  async function loadDashboardData() {
    try {
      setLoading(true);
      const [meRes, interviewsRes, candidatesRes, interviewersRes] = await Promise.all([
        authApi.me().catch(() => null),
        interviewsApi.list().catch(() => []),
        usersApi.listCandidates().catch(() => []),
        usersApi.listInterviewers().catch(() => []),
      ]);

      let interviewerId = meRes?.profile?.interviewer_id;
      if (!interviewerId && interviewersRes?.length > 0) {
        const matching = interviewersRes.find((i) => i.user_id === user.id);
        interviewerId = matching?.id || interviewersRes[0].id;
      }

      // Sort candidates: real user emails first, test generated emails last, then by full_name
      const sortedCandidates = [...candidatesRes].sort((a, b) => {
        const aIsTest = /^[a-z]+\.[a-f0-9]{6}@/i.test(a.user?.email || '');
        const bIsTest = /^[a-z]+\.[a-f0-9]{6}@/i.test(b.user?.email || '');
        if (aIsTest && !bIsTest) return 1;
        if (!aIsTest && bIsTest) return -1;
        return (a.user?.full_name || '').localeCompare(b.user?.full_name || '');
      });

      setProfile(meRes?.profile ? { ...meRes.profile, interviewer_id: interviewerId || meRes.profile.interviewer_id } : { interviewer_id: interviewerId });
      setInterviews(interviewsRes);
      setCandidates(sortedCandidates);
      if (sortedCandidates.length > 0 && !selectedCandidateId) {
        setSelectedCandidateId(sortedCandidates[0].id);
      }
    } catch (err) {
      console.error('Failed to load interviewer dashboard:', err);
    } finally {
      setLoading(false);
    }
  }

  const handleAddQuestion = () => {
    if (newQuestionInput.trim()) {
      setQuestionList([...questionList, newQuestionInput.trim()]);
      setNewQuestionInput('');
    }
  };

  const handleRemoveQuestion = (idx) => {
    setQuestionList(questionList.filter((_, i) => i !== idx));
  };

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      if (!selectedCandidateId) {
        throw new Error('Please select a candidate');
      }

      let currentInterviewerId = profile?.interviewer_id;
      if (!currentInterviewerId) {
        const interviewersList = await usersApi.listInterviewers().catch(() => []);
        const matching = interviewersList.find((i) => i.user_id === user.id);
        currentInterviewerId = matching?.id || (interviewersList.length > 0 ? interviewersList[0].id : null);
      }

      if (!currentInterviewerId) {
        throw new Error('Could not find active interviewer profile. Please verify your interviewer account.');
      }

      const targetCandidate = candidates.find((c) => c.id === selectedCandidateId);
      const payload = {
        title: newTitle || 'Full Stack Engineer Assessment',
        candidate_id: selectedCandidateId,
        interviewer_id: currentInterviewerId,
        scheduled_start: scheduledStart ? new Date(scheduledStart).toISOString() : new Date().toISOString(),
        duration_minutes: Number(duration),
        notes: notes || 'Interview conducted via SignBridge ISL recognition room.',
        questions: questionList,
      };

      await interviewsApi.create(payload);
      setShowScheduleForm(false);
      setNewTitle('');
      setNotes('');
      setScheduleSuccessMsg(
        `Interview "${payload.title}" successfully scheduled for ${targetCandidate?.user?.full_name || 'Candidate'} (${targetCandidate?.user?.email || 'email'}). The invitation is now live on their candidate portal.`
      );
      setTimeout(() => setScheduleSuccessMsg(null), 9000);
      await loadDashboardData();
    } catch (err) {
      setFormError(err.message || 'Failed to schedule interview');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteInterview = async (id) => {
    if (window.confirm('Are you sure you want to cancel and delete this interview session?')) {
      try {
        await interviewsApi.delete(id);
        await loadDashboardData();
      } catch (err) {
        alert(err.message || 'Delete failed');
      }
    }
  };

  return (
    <div className="fade-in" style={{ maxWidth: '1100px', margin: '0 auto', padding: '0 16px' }}>
      {scheduleSuccessMsg && (
        <div className="fade-in" style={{
          background: 'rgba(6, 78, 59, 0.88)',
          border: '1px solid rgba(52, 211, 153, 0.5)',
          color: '#a7f3d0',
          padding: '14px 20px',
          borderRadius: '12px',
          marginBottom: '20px',
          fontSize: '14px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)'
        }}>
          <CheckCircle2 size={18} color="#34d399" />
          <span style={{ fontWeight: '600' }}>{scheduleSuccessMsg}</span>
        </div>
      )}

      {/* Frosted Forest Spruce Hero Glass Banner */}
      <div className="glass-panel" style={{
        padding: '30px 34px',
        marginBottom: '26px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '20px',
        background: 'rgba(7, 27, 30, 0.78)',
        border: '1px solid rgba(136, 184, 186, 0.3)',
        boxShadow: '0 24px 56px -12px rgba(2, 10, 11, 0.7)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div style={{
            width: '64px',
            height: '64px',
            borderRadius: '16px',
            background: 'linear-gradient(135deg, rgba(35, 101, 105, 0.95) 0%, rgba(18, 64, 67, 0.95) 100%)',
            border: '1px solid rgba(178, 214, 215, 0.45)',
            boxShadow: '0 10px 24px -4px rgba(4, 18, 20, 0.5), inset 0 1px 0 rgba(240, 247, 247, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#ffffff'
          }}>
            <Briefcase size={30} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#f0f7f7', margin: 0, letterSpacing: '-0.02em' }}>
                {user.full_name}
              </h1>
              <span className="glass-pill pill-dark">
                <span className="pulse-dot" />
                Interviewer Portal
              </span>
            </div>
            <p style={{ color: '#c2dcdd', fontSize: '13px', margin: '6px 0 0' }}>
              {user.email} • <span style={{ color: '#ffffff', fontWeight: '700' }}>{profile?.designation || 'Lead Engineering Manager'}</span> ({profile?.department || 'Engineering'})
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowScheduleForm(!showScheduleForm)}
          className="glass-btn glass-btn-primary"
          style={{
            padding: '12px 22px',
            borderRadius: '10px',
            fontSize: '13px',
            fontWeight: '700'
          }}
        >
          {showScheduleForm ? (
            <>
              <X size={15} />
              <span>Close Form</span>
            </>
          ) : (
            <>
              <Plus size={15} />
              <span>Schedule New Interview</span>
            </>
          )}
        </button>
      </div>

      {/* Schedule Interview Liquid Glass Form (FR-04, FR-05) */}
      {showScheduleForm && (
        <div className="glass-panel fade-in" style={{
          padding: '32px',
          marginBottom: '28px',
          background: 'rgba(7, 27, 30, 0.82)',
          border: '1px solid rgba(136, 184, 186, 0.35)',
          boxShadow: '0 24px 56px -10px rgba(2, 10, 11, 0.7)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '22px' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: 'rgba(29, 86, 91, 0.45)',
              border: '1px solid rgba(136, 184, 186, 0.3)',
              color: '#c5e2e3',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Calendar size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '19px', fontWeight: '800', color: '#f0f7f7', margin: 0 }}>
                Create & Schedule Video Interview (FR-04)
              </h2>
              <p style={{ fontSize: '13px', color: '#88a9ab', margin: '2px 0 0' }}>
                Set up real-time ISL video room credentials and custom interview questions bank.
              </p>
            </div>
          </div>

          {formError && (
            <div style={{
              background: 'rgba(85, 23, 30, 0.75)',
              border: '1px solid rgba(248, 113, 113, 0.4)',
              color: '#fca5a5',
              padding: '12px 16px',
              borderRadius: '10px',
              marginBottom: '20px',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <AlertCircle size={15} />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleScheduleSubmit}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '20px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', color: '#c2dcdd', fontWeight: '700', marginBottom: '6px' }}>
                  Interview Session Title
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Senior Machine Learning Engineer"
                  className="glass-input"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    fontSize: '14px'
                  }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '13px', color: '#c2dcdd', fontWeight: '700' }}>
                    Select Target Candidate
                  </label>
                  <span style={{ fontSize: '11px', color: '#88a9ab' }}>
                    {candidates.filter((c) => {
                      if (!candidateSearch.trim()) return true;
                      const q = candidateSearch.toLowerCase();
                      return (
                        (c.user?.full_name || '').toLowerCase().includes(q) ||
                        (c.user?.email || '').toLowerCase().includes(q)
                      );
                    }).length} candidate(s)
                  </span>
                </div>

                <input
                  type="text"
                  placeholder="Filter candidate by name or email (e.g. akash, nithya)..."
                  value={candidateSearch}
                  onChange={(e) => setCandidateSearch(e.target.value)}
                  className="glass-input"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    fontSize: '12px',
                    marginBottom: '8px'
                  }}
                />

                <select
                  value={selectedCandidateId}
                  onChange={(e) => setSelectedCandidateId(e.target.value)}
                  className="glass-input"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    fontSize: '14px'
                  }}
                >
                  {candidates
                    .filter((c) => {
                      if (!candidateSearch.trim()) return true;
                      const q = candidateSearch.toLowerCase();
                      return (
                        (c.user?.full_name || '').toLowerCase().includes(q) ||
                        (c.user?.email || '').toLowerCase().includes(q)
                      );
                    })
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.user?.full_name || 'Candidate'} — {c.user?.email} (Mode: {c.preferred_communication_mode?.toUpperCase() || 'ISL'})
                      </option>
                    ))}
                </select>

                {(() => {
                  const sel = candidates.find((c) => c.id === selectedCandidateId);
                  if (!sel) return null;
                  return (
                    <div style={{
                      marginTop: '8px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      background: 'rgba(16, 52, 56, 0.55)',
                      border: '1px solid rgba(52, 211, 153, 0.3)',
                      fontSize: '12px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}>
                      <CheckCircle2 size={14} color="#6ee7b7" />
                      <div>
                        <strong style={{ color: '#ffffff' }}>Target:</strong> {sel.user?.full_name} (<code>{sel.user?.email}</code>)
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', color: '#c2dcdd', fontWeight: '700', marginBottom: '6px' }}>
                  Scheduled Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={scheduledStart}
                  onChange={(e) => setScheduledStart(e.target.value)}
                  className="glass-input"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    fontSize: '14px'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '13px', color: '#c2dcdd', fontWeight: '700', marginBottom: '6px' }}>
                  Duration (Minutes)
                </label>
                <input
                  type="number"
                  min="15"
                  max="180"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="glass-input"
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    fontSize: '14px'
                  }}
                />
              </div>
            </div>

            {/* Questions Bank for Session (FR-05) */}
            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#c2dcdd', fontWeight: '700', marginBottom: '8px' }}>
                <HelpCircle size={15} color="#88b8ba" />
                <span>Assigned Interview Questions Bank (FR-05)</span>
              </label>
              <div style={{ display: 'flex', gap: '10px', marginBottom: '14px' }}>
                <input
                  type="text"
                  value={newQuestionInput}
                  onChange={(e) => setNewQuestionInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddQuestion();
                    }
                  }}
                  placeholder="Type an interview question for candidate..."
                  className="glass-input"
                  style={{
                    flex: 1,
                    padding: '11px 14px',
                    borderRadius: '10px',
                    fontSize: '13px'
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddQuestion}
                  className="glass-btn glass-btn-primary"
                  style={{
                    padding: '11px 20px',
                    borderRadius: '10px',
                    fontSize: '13px',
                    fontWeight: '700'
                  }}
                >
                  <Plus size={15} />
                  <span>Add Question</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {questionList.map((q, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: 'rgba(14, 46, 50, 0.55)',
                      padding: '12px 16px',
                      borderRadius: '10px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '13px',
                      color: '#f0f7f7',
                      border: '1px solid rgba(136, 184, 186, 0.22)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span className="glass-pill pill-dark" style={{ padding: '2px 8px', fontSize: '10px' }}>
                        Q{idx + 1}
                      </span>
                      <span style={{ fontWeight: '600' }}>{q}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(idx)}
                      className="glass-btn glass-btn-danger"
                      title="Remove question"
                      style={{
                        padding: '6px',
                        borderRadius: '6px',
                        fontSize: '12px'
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="glass-btn glass-btn-primary"
              style={{
                padding: '13px 28px',
                borderRadius: '10px',
                fontSize: '14px',
                fontWeight: '700'
              }}
            >
              <CheckCircle2 size={15} />
              <span>{submitting ? 'Creating Interview...' : 'Confirm & Schedule Interview Room'}</span>
            </button>
          </form>
        </div>
      )}

      {/* Interviews List */}
      <div className="glass-panel" style={{ padding: '30px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '22px', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '19px', fontWeight: '800', color: '#f0f7f7', margin: 0 }}>
              Candidate Interview Pipeline
            </h2>
            <p style={{ color: '#88a9ab', fontSize: '13px', margin: '4px 0 0' }}>
              Manage sessions, launch real-time video rooms, and inspect sign translations.
            </p>
          </div>
          <span className="glass-pill pill-dark">
            <Users size={12} />
            <span>{interviews.length} Sessions Total</span>
          </span>
        </div>

        {loading ? (
          <div style={{ color: '#88a9ab', textAlign: 'center', padding: '36px' }}>
            <div className="pulse-dot" style={{ marginBottom: '8px' }} />
            <div>Loading interview sessions...</div>
          </div>
        ) : interviews.length === 0 ? (
          <div style={{ color: '#88a9ab', textAlign: 'center', padding: '36px' }}>
            No scheduled interviews found. Click "Schedule New Interview" above to create one.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {interviews.map((interview) => (
              <div
                key={interview.id}
                className="glass-panel glass-card-interactive"
                style={{
                  background: 'rgba(11, 38, 42, 0.65)',
                  borderRadius: '14px',
                  padding: '18px 24px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '16px',
                  border: '1px solid rgba(136, 184, 186, 0.24)',
                  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <h3 style={{ fontSize: '17px', fontWeight: '800', color: '#f0f7f7', margin: 0 }}>
                      {interview.title}
                    </h3>
                    <span className="glass-pill pill-dark">
                      <span className="pulse-dot" />
                      {interview.status}
                    </span>
                  </div>

                  <div style={{ fontSize: '13px', color: '#c2dcdd', marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center' }}>
                    <span>Candidate: <strong style={{ color: '#ffffff' }}>{interview.candidate?.user?.full_name || 'Candidate (DHH)'}</strong></span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={13} />
                      <strong style={{ color: '#ffffff' }}>{interview.duration_minutes} min</strong>
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Key size={13} />
                      <code style={{ color: '#ffffff', background: 'rgba(5, 21, 23, 0.8)', border: '1px solid rgba(136, 184, 186, 0.3)', padding: '2px 8px', borderRadius: '6px', fontWeight: '700', fontFamily: 'monospace' }}>{interview.meeting_room_id}</code>
                    </span>
                  </div>

                  <div style={{ fontSize: '12px', color: '#88a9ab', marginTop: '6px' }}>
                    Candidate Skills: {interview.candidate?.skills || 'Python, Machine Learning, ISL Native'}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => onJoinInterview(interview)}
                    className="glass-btn glass-btn-primary"
                    style={{
                      padding: '10px 20px',
                      borderRadius: '10px',
                      fontSize: '13px',
                      fontWeight: '700'
                    }}
                  >
                    <Video size={15} />
                    <span>Enter Room</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onViewResults(interview)}
                    className="glass-btn"
                    style={{
                      padding: '10px 18px',
                      borderRadius: '10px',
                      fontSize: '13px'
                    }}
                  >
                    <FileText size={15} />
                    <span>Results & Transcripts</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteInterview(interview.id)}
                    className="glass-btn glass-btn-danger"
                    title="Cancel Interview"
                    style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      fontSize: '13px'
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
