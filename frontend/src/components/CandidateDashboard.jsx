import React, { useState, useEffect } from 'react';
import { GraduationCap, Sparkles, Video, Calendar, FileText, CheckCircle2, User, ArrowRight, RotateCw } from 'lucide-react';
import { interviewsApi, authApi, systemApi, usersApi } from '../api';

export default function CandidateDashboard({ user, onJoinInterview, onViewResults }) {
  const [profile, setProfile] = useState(null);
  const [candidateId, setCandidateId] = useState(null);
  const [interviews, setInterviews] = useState([]);
  const [allInterviewsList, setAllInterviewsList] = useState([]);
  const [showPracticeSessions, setShowPracticeSessions] = useState(false);
  const [signClasses, setSignClasses] = useState([]);
  const [loading, setLoading] = useState(true);

  async function loadData() {
    try {
      setLoading(true);
      const [meRes, candidatesRes, signsRes, allInterviews] = await Promise.all([
        authApi.me().catch(() => null),
        usersApi.listCandidates().catch(() => []),
        systemApi.signClasses().catch(() => []),
        interviewsApi.list().catch(() => []),
      ]);

      let cid = meRes?.profile?.candidate_id;
      if (!cid && candidatesRes?.length > 0) {
        const matching = candidatesRes.find((c) => c.user_id === user.id);
        cid = matching?.id;
      }
      setCandidateId(cid);

      if (meRes?.profile) {
        setProfile(meRes.profile);
      } else if (cid) {
        setProfile({ candidate_id: cid });
      }

      setAllInterviewsList(allInterviews);

      // Strictly filter interviews targeted for THIS candidate account
      const targeted = allInterviews.filter(
        (i) =>
          (cid && i.candidate_id === cid) ||
          (cid && i.candidate?.id === cid) ||
          (user.id && i.candidate?.user_id === user.id) ||
          (user.email && i.candidate?.user?.email?.toLowerCase() === user.email.toLowerCase())
      );

      setInterviews(targeted);
      setSignClasses(signsRes);
    } catch (err) {
      console.error('Failed to load candidate dashboard:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [user]);

  return (
    <div className="fade-in" style={{ maxWidth: '1100px', margin: '0 auto', padding: '0 16px' }}>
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
            <User size={30} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#f0f7f7', margin: 0, letterSpacing: '-0.02em' }}>
                {user.full_name}
              </h1>
              <span className="glass-pill pill-dark">
                <span className="pulse-dot" />
                Candidate Portal
              </span>
            </div>
            <p style={{ color: '#c2dcdd', fontSize: '13px', margin: '6px 0 0' }}>
              {user.email} • {profile?.phone || '+91-9876543210'}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px' }}>
          <div style={{
            background: 'rgba(14, 46, 50, 0.55)',
            border: '1px solid rgba(136, 184, 186, 0.25)',
            padding: '10px 18px',
            borderRadius: '12px',
            textAlign: 'right',
            backdropFilter: 'blur(10px)'
          }}>
            <div style={{ fontSize: '11px', color: '#88a9ab', textTransform: 'uppercase', fontWeight: '700' }}>
              Communication Mode
            </div>
            <div style={{ fontSize: '14px', fontWeight: '800', color: '#c5e2e3', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
              <CheckCircle2 size={16} color="#88b8ba" />
              <span>ISL + Live Captions</span>
            </div>
          </div>
        </div>
      </div>

      {/* Two Column Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '22px', marginBottom: '28px' }}>
        {/* Candidate Profile Details Card */}
        <div className="glass-panel" style={{ padding: '26px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'rgba(29, 86, 91, 0.4)',
              border: '1px solid rgba(136, 184, 186, 0.3)',
              color: '#c5e2e3',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <GraduationCap size={18} />
            </div>
            <h2 style={{ fontSize: '16px', fontWeight: '800', color: '#f0f7f7', margin: 0 }}>
              Profile Qualifications (FR-03)
            </h2>
          </div>
          <div style={{ fontSize: '13px', lineHeight: '2.1', color: '#c2dcdd' }}>
            <div>
              <strong style={{ color: '#88a9ab' }}>Education:</strong>{' '}
              {profile?.education || 'B.Tech in Computer Science, IIT Madras'}
            </div>
            <div>
              <strong style={{ color: '#88a9ab' }}>Technical Skills:</strong>{' '}
              {profile?.skills || 'Python, FastAPI, React, Machine Learning, ISL Native'}
            </div>
            <div>
              <strong style={{ color: '#88a9ab' }}>Resume:</strong>{' '}
              <a
                href={profile?.resume_url || '#'}
                target="_blank"
                rel="noreferrer"
                style={{ color: '#c5e2e3', fontWeight: '800', textDecoration: 'underline' }}
              >
                rahul_verma_cv.pdf
              </a>
            </div>
          </div>
        </div>

        {/* Preparation & Supported Signs Card */}
        <div className="glass-panel" style={{ padding: '26px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'rgba(29, 86, 91, 0.4)',
                border: '1px solid rgba(136, 184, 186, 0.3)',
                color: '#c5e2e3',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Sparkles size={18} />
              </div>
              <h2 style={{ fontSize: '16px', fontWeight: '800', color: '#f0f7f7', margin: 0 }}>
                Supported ISL Vocabulary ({signClasses.length})
              </h2>
            </div>
            <span className="glass-pill pill-dark" style={{ fontSize: '10px' }}>
              90%+ Target
            </span>
          </div>
          <p style={{ fontSize: '12px', color: '#88a9ab', marginBottom: '12px', lineHeight: '1.5' }}>
            MediaPipe computer vision tracks upper-body and hand landmarks for these isolated signs:
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
            {signClasses.map((sc) => (
              <span
                key={sc.id}
                style={{
                  background: 'rgba(14, 46, 50, 0.7)',
                  border: '1px solid rgba(136, 184, 186, 0.28)',
                  color: '#eaf4f4',
                  padding: '5px 12px',
                  borderRadius: '14px',
                  fontSize: '12px',
                  fontWeight: '700',
                  boxShadow: '0 2px 6px rgba(0, 0, 0, 0.25)',
                  backdropFilter: 'blur(8px)'
                }}
              >
                {sc.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Scheduled Interviews Section */}
      <div className="glass-panel" style={{ padding: '30px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '22px', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2 style={{ fontSize: '19px', fontWeight: '800', color: '#f0f7f7', margin: 0 }}>
                Your Scheduled Video Interviews
              </h2>
              <span className="glass-pill pill-dark" style={{ fontSize: '11px' }}>
                {user.email}
              </span>
            </div>
            <p style={{ color: '#88a9ab', fontSize: '13px', margin: '4px 0 0' }}>
              Sessions scheduled specifically for your candidate profile.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              onClick={loadData}
              className="glass-btn"
              title="Refresh scheduled interviews"
              style={{ padding: '7px 12px', fontSize: '12px' }}
            >
              <RotateCw size={13} />
              <span>Refresh</span>
            </button>
            <span className="glass-pill pill-dark" style={{
              background: interviews.length > 0 ? 'rgba(16, 185, 129, 0.2)' : 'rgba(100, 116, 139, 0.2)',
              color: interviews.length > 0 ? '#6ee7b7' : '#94a3b8',
              border: `1px solid ${interviews.length > 0 ? 'rgba(52, 211, 153, 0.4)' : 'rgba(148, 163, 184, 0.3)'}`
            }}>
              {interviews.length} Scheduled For You
            </span>
          </div>
        </div>

        {loading ? (
          <div style={{ color: '#88a9ab', textAlign: 'center', padding: '36px' }}>
            <div className="pulse-dot" style={{ marginBottom: '8px' }} />
            <div>Loading interview sessions...</div>
          </div>
        ) : interviews.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: '36px 20px',
            background: 'rgba(6, 22, 25, 0.55)',
            borderRadius: '16px',
            border: '1px dashed rgba(136, 184, 186, 0.3)'
          }}>
            <Calendar size={36} color="#88b8ba" style={{ marginBottom: '12px', opacity: 0.8 }} />
            <div style={{ fontSize: '16px', fontWeight: '800', color: '#f0f7f7' }}>
              No Interviews Scheduled Yet for Your Account
            </div>
            <p style={{ color: '#88a9ab', fontSize: '13px', maxWidth: '520px', margin: '8px auto 16px', lineHeight: '1.5' }}>
              Interviews created specifically for <strong>{user.full_name}</strong> (<code>{user.email}</code>) will appear here as soon as scheduled by an interviewer.
            </p>
            <div style={{ fontSize: '12px', color: '#c2dcdd', marginBottom: '20px' }}>
              Your Candidate ID: <code style={{ color: '#ffffff', background: 'rgba(5, 21, 23, 0.8)', padding: '2px 8px', borderRadius: '4px' }}>{candidateId || user.id}</code>
            </div>

            {allInterviewsList.length > 0 && (
              <div style={{ borderTop: '1px solid rgba(136, 184, 186, 0.15)', paddingTop: '16px', marginTop: '16px' }}>
                <button
                  type="button"
                  onClick={() => setShowPracticeSessions(!showPracticeSessions)}
                  className="glass-btn"
                  style={{ fontSize: '12px', padding: '8px 16px', margin: '0 auto' }}
                >
                  <Sparkles size={13} color="#88b8ba" />
                  <span>
                    {showPracticeSessions ? 'Hide Practice Sessions' : `Explore Practice/Demo Sessions (${allInterviewsList.length})`}
                  </span>
                </button>
              </div>
            )}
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
                  border: '1px solid rgba(52, 211, 153, 0.35)',
                  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <h3 style={{ fontSize: '17px', fontWeight: '800', color: '#f0f7f7', margin: 0 }}>
                      {interview.title}
                    </h3>
                    <span className="glass-pill pill-dark" style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#6ee7b7', border: '1px solid rgba(52, 211, 153, 0.4)' }}>
                      <span className="pulse-dot" style={{ background: '#10b981' }} />
                      Scheduled For You
                    </span>
                    <span className="glass-pill pill-dark">
                      {interview.status}
                    </span>
                  </div>

                  <div style={{ fontSize: '13px', color: '#c2dcdd', marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
                    <span>Interviewer: <strong style={{ color: '#ffffff' }}>{interview.interviewer?.user?.full_name || 'Technical Interviewer'}</strong></span>
                    <span>Duration: <strong style={{ color: '#ffffff' }}>{interview.duration_minutes} min</strong></span>
                    <span>Room: <code style={{ color: '#ffffff', background: 'rgba(5, 21, 23, 0.8)', border: '1px solid rgba(136, 184, 186, 0.3)', padding: '2px 8px', borderRadius: '6px', fontWeight: '700', fontFamily: 'monospace' }}>{interview.meeting_room_id}</code></span>
                  </div>

                  {interview.notes && (
                    <div style={{ fontSize: '12px', color: '#88a9ab', marginTop: '6px', fontStyle: 'italic' }}>
                      Note: {interview.notes}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '10px' }}>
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
                    <span>Join Room</span>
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
                    <span>Transcripts</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Practice / Demo Sessions Drawer (Only shown when explicitly toggled by user) */}
        {showPracticeSessions && allInterviewsList.length > 0 && (
          <div style={{ marginTop: '24px', borderTop: '1px solid rgba(136, 184, 186, 0.2)', paddingTop: '20px' }}>
            <div style={{ fontSize: '13px', fontWeight: '800', color: '#c5e2e3', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sparkles size={15} color="#88b8ba" />
              <span>Available Demo & Practice Sessions (for audio, speaker & camera test)</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {allInterviewsList.map((interview) => (
                <div
                  key={`practice_${interview.id}`}
                  className="glass-panel"
                  style={{
                    padding: '12px 18px',
                    borderRadius: '10px',
                    background: 'rgba(8, 28, 31, 0.5)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    border: '1px solid rgba(136, 184, 186, 0.18)'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: '700', color: '#f0f7f7', fontSize: '14px' }}>
                      {interview.title}
                    </div>
                    <div style={{ fontSize: '11px', color: '#88a9ab', marginTop: '2px' }}>
                      Room: <code>{interview.meeting_room_id}</code> • Candidate: {interview.candidate?.user?.email || interview.candidate_id}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJoinInterview(interview)}
                    className="glass-btn glass-btn-primary"
                    style={{ padding: '6px 14px', fontSize: '12px' }}
                  >
                    <Video size={13} />
                    <span>Practice in Room</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
