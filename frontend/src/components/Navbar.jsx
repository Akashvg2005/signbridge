import React from 'react';
import Logo from './Logo';
import { LayoutDashboard, Video, FileText, LogOut } from 'lucide-react';
import { setStoredToken, setStoredUser } from '../api';

export default function Navbar({ currentUser, activeView, onNavigate, onLogout }) {
  const handleLogoutClick = () => {
    setStoredToken(null);
    setStoredUser(null);
    onLogout();
  };

  const isCandidate = currentUser?.role === 'candidate';

  return (
    <header style={{
      position: 'sticky',
      top: '16px',
      zIndex: 50,
      maxWidth: '1200px',
      margin: '0 auto 28px',
      padding: '0 16px'
    }}>
      <div className="glass-panel" style={{
        padding: '12px 24px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px',
        borderRadius: '16px',
        background: 'rgba(7, 27, 30, 0.72)',
        border: '1px solid rgba(136, 184, 186, 0.28)',
        boxShadow: '0 16px 36px -10px rgba(2, 10, 11, 0.6)'
      }}>
        {/* Modern Vector Brand Logo */}
        <div
          onClick={() => onNavigate('dashboard')}
          style={{ cursor: 'pointer' }}
        >
          <Logo size={38} subtitle="Real-Time ISL Interview Platform" />
        </div>

        {/* Navigation Tabs */}
        {currentUser && (
          <nav style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className={`glass-btn ${activeView === 'dashboard' ? 'glass-btn-primary' : ''}`}
              style={{
                padding: '8px 16px',
                fontSize: '13px',
                borderRadius: '10px'
              }}
            >
              <LayoutDashboard size={15} />
              <span>Dashboard</span>
            </button>

            {activeView === 'room' && (
              <button
                type="button"
                onClick={() => onNavigate('room')}
                className="glass-btn glass-btn-primary"
                style={{
                  padding: '8px 16px',
                  fontSize: '13px',
                  borderRadius: '10px'
                }}
              >
                <span className="pulse-dot" />
                <Video size={15} />
                <span>Live Interview Room</span>
              </button>
            )}

            {activeView === 'results' && (
              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="glass-btn glass-btn-primary"
                style={{
                  padding: '8px 16px',
                  fontSize: '13px',
                  borderRadius: '10px'
                }}
              >
                <FileText size={15} />
                <span>Review & Transcripts</span>
              </button>
            )}
          </nav>
        )}

        {/* User Profile / Status */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          {currentUser ? (
            <>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '13px', fontWeight: '800', color: '#f0f7f7' }}>
                  {currentUser.full_name}
                </div>
                <span className="glass-pill pill-dark" style={{ marginTop: '2px', fontSize: '10px' }}>
                  <span className="pulse-dot" />
                  {isCandidate ? 'Candidate (DHH)' : currentUser.role}
                </span>
              </div>

              <button
                type="button"
                onClick={handleLogoutClick}
                className="glass-btn"
                style={{
                  padding: '7px 13px',
                  fontSize: '12px',
                  borderRadius: '8px'
                }}
              >
                <LogOut size={13} />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <div className="glass-pill pill-dark">
              <span className="pulse-dot" />
              SignBridge Active
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
