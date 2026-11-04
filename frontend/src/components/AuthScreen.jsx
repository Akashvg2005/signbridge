import React, { useState } from 'react';
import Logo from './Logo';
import { UserCheck, Briefcase, ArrowRight, AlertCircle } from 'lucide-react';
import { authApi, setStoredToken, setStoredUser } from '../api';

export default function AuthScreen({ onLoginSuccess }) {
  const [isRegister, setIsRegister] = useState(false);
  const [role, setRole] = useState('candidate');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  // Role specific fields
  const [phone, setPhone] = useState('');
  const [education, setEducation] = useState('');
  const [skills, setSkills] = useState('');
  const [preferredMode, setPreferredMode] = useState('isl');
  const [department, setDepartment] = useState('Engineering');
  const [designation, setDesignation] = useState('Technical Interviewer');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleDemoLogin = async (demoRole) => {
    setError(null);
    setLoading(true);
    let demoEmail = '';
    let demoPwd = '';

    if (demoRole === 'candidate') {
      demoEmail = 'rahul.candidate@gmail.com';
      demoPwd = 'candidate123';
    } else if (demoRole === 'interviewer') {
      demoEmail = 'interviewer@techcorp.com';
      demoPwd = 'interviewer123';
    } else {
      demoEmail = 'admin@signbridge.ai';
      demoPwd = 'admin123';
    }

    try {
      const res = await authApi.login(demoEmail, demoPwd);
      setStoredToken(res.access_token);
      setStoredUser(res.user);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err.message || 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isRegister) {
        const payload = {
          email,
          password,
          full_name: fullName,
          role,
          ...(role === 'candidate'
            ? { phone, education, skills, preferred_communication_mode: preferredMode }
            : { department, designation }),
        };
        const res = await authApi.register(payload);
        setStoredToken(res.access_token);
        setStoredUser(res.user);
        onLoginSuccess(res.user);
      } else {
        const res = await authApi.login(email, password);
        setStoredToken(res.access_token);
        setStoredUser(res.user);
        onLoginSuccess(res.user);
      }
    } catch (err) {
      setError(err.message || 'Authentication error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fade-in" style={{ maxWidth: '480px', margin: '30px auto', padding: '0 16px' }}>
      <div className="glass-panel" style={{
        padding: '36px 32px',
        borderRadius: '20px',
        background: 'rgba(7, 27, 30, 0.78)',
        border: '1px solid rgba(136, 184, 186, 0.3)',
        boxShadow: '0 24px 56px -12px rgba(2, 10, 11, 0.7)'
      }}>
        {/* Brand Logo & Title */}
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
            <Logo size={48} showText={false} />
          </div>
          <h2 style={{
            fontSize: '22px',
            fontWeight: '800',
            letterSpacing: '-0.02em',
            color: '#f0f7f7',
            margin: 0
          }}>
            {isRegister ? 'Create SignBridge Account' : 'Welcome to SignBridge'}
          </h2>
          <p style={{ color: '#c2dcdd', fontSize: '13px', marginTop: '6px', lineHeight: '1.5' }}>
            {isRegister
              ? 'Empowering accessible job interviews with real-time Indian Sign Language AI.'
              : 'Sign in to access your video interview room & live transcripts.'}
          </p>
        </div>

        {/* 1-Click Demo Logins */}
        {!isRegister && (
          <div style={{
            background: 'rgba(14, 46, 50, 0.55)',
            border: '1px solid rgba(136, 184, 186, 0.25)',
            borderRadius: '14px',
            padding: '16px',
            marginBottom: '24px'
          }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '12px'
            }}>
              <span style={{ fontSize: '11px', fontWeight: '800', color: '#c5e2e3', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Quick 1-Click Demo Profiles
              </span>
              <span className="glass-pill pill-dark" style={{ fontSize: '10px' }}>Instant Test</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <button
                type="button"
                onClick={() => handleDemoLogin('candidate')}
                disabled={loading}
                className="glass-btn glass-btn-primary"
                style={{
                  padding: '11px',
                  borderRadius: '10px',
                  fontSize: '12px',
                  fontWeight: '700'
                }}
              >
                <UserCheck size={14} />
                <span>Rahul (Candidate)</span>
              </button>
              <button
                type="button"
                onClick={() => handleDemoLogin('interviewer')}
                disabled={loading}
                className="glass-btn"
                style={{
                  padding: '11px',
                  borderRadius: '10px',
                  fontSize: '12px',
                  fontWeight: '700'
                }}
              >
                <Briefcase size={14} />
                <span>Sarah (Interviewer)</span>
              </button>
            </div>
          </div>
        )}

        {error && (
          <div style={{
            background: 'rgba(85, 23, 30, 0.75)',
            border: '1px solid rgba(248, 113, 113, 0.4)',
            color: '#fca5a5',
            padding: '12px 14px',
            borderRadius: '12px',
            fontSize: '13px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {isRegister && (
            <>
              {/* Role Selector Tabs */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '16px',
                background: 'rgba(5, 21, 23, 0.7)',
                padding: '4px',
                borderRadius: '12px',
                border: '1px solid rgba(136, 184, 186, 0.2)'
              }}>
                <button
                  type="button"
                  onClick={() => setRole('candidate')}
                  className={`glass-btn ${role === 'candidate' ? 'glass-btn-primary' : ''}`}
                  style={{
                    padding: '8px',
                    fontSize: '13px',
                    borderRadius: '8px'
                  }}
                >
                  Candidate (DHH)
                </button>
                <button
                  type="button"
                  onClick={() => setRole('interviewer')}
                  className={`glass-btn ${role === 'interviewer' ? 'glass-btn-primary' : ''}`}
                  style={{
                    padding: '8px',
                    fontSize: '13px',
                    borderRadius: '8px'
                  }}
                >
                  Interviewer
                </button>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '13px', color: '#c2dcdd', fontWeight: '600', marginBottom: '6px' }}>
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Rahul Verma"
                  className="glass-input"
                  style={{
                    width: '100%',
                    padding: '11px 14px',
                    borderRadius: '10px',
                    fontSize: '14px'
                  }}
                />
              </div>

              {role === 'candidate' ? (
                <>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '13px', color: '#c2dcdd', fontWeight: '600', marginBottom: '6px' }}>
                      Education & Degree
                    </label>
                    <input
                      type="text"
                      value={education}
                      onChange={(e) => setEducation(e.target.value)}
                      placeholder="e.g. B.Tech Computer Science"
                      className="glass-input"
                      style={{
                        width: '100%',
                        padding: '11px 14px',
                        borderRadius: '10px',
                        fontSize: '14px'
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '13px', color: '#c2dcdd', fontWeight: '600', marginBottom: '6px' }}>
                      Key Skills
                    </label>
                    <input
                      type="text"
                      value={skills}
                      onChange={(e) => setSkills(e.target.value)}
                      placeholder="e.g. Python, SQL, ISL Fluent"
                      className="glass-input"
                      style={{
                        width: '100%',
                        padding: '11px 14px',
                        borderRadius: '10px',
                        fontSize: '14px'
                      }}
                    />
                  </div>
                </>
              ) : (
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '13px', color: '#c2dcdd', fontWeight: '600', marginBottom: '6px' }}>
                    Department & Title
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. Engineering Manager"
                    className="glass-input"
                    style={{
                      width: '100%',
                      padding: '11px 14px',
                      borderRadius: '10px',
                      fontSize: '14px'
                    }}
                  />
                </div>
              )}
            </>
          )}

          <div style={{ marginBottom: '14px' }}>
            <label style={{ display: 'block', fontSize: '13px', color: '#c2dcdd', fontWeight: '600', marginBottom: '6px' }}>
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@signbridge.ai"
              className="glass-input"
              style={{
                width: '100%',
                padding: '11px 14px',
                borderRadius: '10px',
                fontSize: '14px'
              }}
            />
          </div>

          <div style={{ marginBottom: '22px' }}>
            <label style={{ display: 'block', fontSize: '13px', color: '#c2dcdd', fontWeight: '600', marginBottom: '6px' }}>
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="glass-input"
              style={{
                width: '100%',
                padding: '11px 14px',
                borderRadius: '10px',
                fontSize: '14px'
              }}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="glass-btn glass-btn-primary"
            style={{
              width: '100%',
              padding: '13px',
              borderRadius: '12px',
              fontSize: '14px',
              fontWeight: '700',
              opacity: loading ? 0.7 : 1
            }}
          >
            <span>{loading ? 'Processing...' : isRegister ? 'Complete Registration' : 'Sign In to Portal'}</span>
            <ArrowRight size={15} />
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: '20px' }}>
          <button
            type="button"
            onClick={() => {
              setIsRegister(!isRegister);
              setError(null);
            }}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#88b8ba',
              fontSize: '13px',
              cursor: 'pointer',
              fontWeight: '600'
            }}
          >
            {isRegister
              ? '← Back to Sign In'
              : 'Need a new account? Register here →'}
          </button>
        </div>
      </div>
    </div>
  );
}
