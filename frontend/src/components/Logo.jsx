import React from 'react';

export default function Logo({ size = 38, showText = true, subtitle = "AI-Powered ISL Interview Platform" }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '12px' }}>
      <div style={{
        width: `${size}px`,
        height: `${size}px`,
        borderRadius: `${Math.round(size * 0.32)}px`,
        background: 'linear-gradient(135deg, rgba(35, 101, 105, 0.9) 0%, rgba(7, 31, 34, 0.95) 100%)',
        padding: '1.5px',
        boxShadow: '0 8px 20px -4px rgba(4, 18, 20, 0.5), 0 0 12px rgba(136, 184, 186, 0.2)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        backdropFilter: 'blur(12px)'
      }}>
        <div style={{
          width: '100%',
          height: '100%',
          borderRadius: `${Math.round(size * 0.30)}px`,
          background: 'linear-gradient(145deg, rgba(14, 53, 56, 0.85) 0%, rgba(5, 21, 23, 0.95) 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '1px solid rgba(136, 184, 186, 0.35)'
        }}>
          {/* Custom precision geometric bridge & communication wave icon */}
          <svg
            width={Math.round(size * 0.62)}
            height={Math.round(size * 0.62)}
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M3 17C6 9 9 9 12 17C15 9 18 9 21 17"
              stroke="#c5e2e3"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="12" cy="7" r="2.8" fill="#88b8ba" />
            <path
              d="M4 19.5H20"
              stroke="#4b8588"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="1 2.5"
            />
          </svg>
        </div>
      </div>

      {showText && (
        <div style={{ textAlign: 'left' }}>
          <div style={{
            fontFamily: 'var(--font-brand)',
            fontSize: `${Math.round(size * 0.6)}px`,
            fontWeight: '900',
            letterSpacing: '-0.025em',
            lineHeight: 1.05,
            color: '#ffffff',
            textShadow: '0 2px 10px rgba(2, 10, 11, 0.45)'
          }}>
            Sign<span style={{ color: '#9ccfd0' }}>Bridge</span>
          </div>
          {subtitle && (
            <div style={{
              fontSize: '10px',
              fontWeight: '700',
              color: '#c2dcdd',
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              marginTop: '3px'
            }}>
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
