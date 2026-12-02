import React from "react";

export default function DashboardHeader({ title, subtitle }) {
  return (
    <>
      <header className="ov-header">
        <img
          src="/uganda-flag-ribbon.png"
          alt="Waving Uganda flag ribbon"
          width="654"
          height="192"
          className="ov-header-ribbon"
        />
        <div className="ov-header-row">
          <div className="ov-header-left">
            <h1 className="ov-header-title">{title}</h1>
            <p className="ov-header-sub">{subtitle}</p>
          </div>
        </div>
      </header>
      <div className="ov-uganda-stripe" aria-hidden="true">
        <span className="s-black" />
        <span className="s-gold" />
        <span className="s-red" />
      </div>
    </>
  );
}
