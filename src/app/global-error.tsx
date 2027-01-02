"use client";

import * as React from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Root application error.", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          backgroundColor: "#FDF2F4",
          color: "#111827",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
        }}
      >
        <section
          role="alert"
          style={{
            width: "100%",
            maxWidth: "440px",
            borderRadius: "16px",
            border: "1px solid #F6D8DD",
            backgroundColor: "#FFFFFF",
            padding: "28px",
            textAlign: "center",
            boxShadow: "0 12px 32px -12px rgba(15, 23, 42, 0.14)",
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#A84D5F",
            }}
          >
            GT Galaxy
          </p>
          <h1 style={{ margin: "10px 0 0", fontSize: "20px", fontWeight: 700 }}>
            Unexpected application error
          </h1>
          <p
            style={{
              margin: "10px 0 0",
              fontSize: "13px",
              lineHeight: 1.5,
              color: "#4B5563",
            }}
          >
            The page could not finish rendering. Try reloading to restore your session safely.
          </p>
          {error.digest && (
            <p
              style={{
                margin: "10px 0 0",
                fontSize: "11px",
                fontFamily: "ui-monospace, monospace",
                color: "#6B7280",
              }}
            >
              Ref: {error.digest}
            </p>
          )}
          <div
            style={{
              marginTop: "20px",
              display: "flex",
              justifyContent: "center",
              gap: "10px",
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              onClick={reset}
              style={{
                cursor: "pointer",
                borderRadius: "10px",
                border: "none",
                backgroundColor: "#C9687A",
                color: "#FFFFFF",
                padding: "9px 18px",
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                cursor: "pointer",
                borderRadius: "10px",
                border: "1px solid #E5E7EB",
                backgroundColor: "#FFFFFF",
                color: "#374151",
                padding: "9px 18px",
                fontSize: "13px",
                fontWeight: 600,
              }}
            >
              Reload page
            </button>
          </div>
        </section>
      </body>
    </html>
  );
}
