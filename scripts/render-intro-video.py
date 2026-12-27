"""
Render Folio v0.3.0 (Noon Underscore) intro video (1920x1080, 24fps, 24.0s)
and poster image using headless Playwright + numpy synthesized ambient audio + FFmpeg.

Usage:
    python scripts/render-intro-video.py
"""

from __future__ import annotations

import math
import os
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT_VIDEO = ROOT / "docs" / "assets" / "folio-intro.mp4"
OUT_POSTER = ROOT / "docs" / "assets" / "folio-poster.jpg"

FPS = 24
DURATION_S = 24.0
TOTAL_FRAMES = int(FPS * DURATION_S)  # 576
SAMPLE_RATE = 44100


SCENE_HTML = r"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1280px;
    height: 720px;
    overflow: hidden;
    font-family: "Inter", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif;
    background: #FFFFFF;
    color: #0B0B0D;
    -webkit-font-smoothing: antialiased;
  }

  .stage {
    position: relative;
    width: 1280px;
    height: 720px;
    overflow: hidden;
    background: #FFFFFF;
  }

  .scene {
    position: absolute;
    inset: 0;
    opacity: 0;
    pointer-events: none;
    overflow: hidden;
  }

  /* Common editorial accents */
  .blue-bar {
    background: #0A32FF;
    display: inline-block;
  }
  .dotted-rule {
    height: 2px;
    width: 100%;
    background-image: radial-gradient(circle, #98989D 1.2px, transparent 1.3px);
    background-size: 7px 2px;
    background-repeat: repeat-x;
  }
  .dotted-rule.dark {
    background-image: radial-gradient(circle, #55555B 1.2px, transparent 1.3px);
  }
  .mono {
    font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
  }

  /* Top subtle chrome bar for light scenes */
  .chrome {
    position: absolute;
    top: 28px;
    left: 48px;
    right: 48px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #5C5C61;
    border-bottom: 1px solid #DEDEDE;
    padding-bottom: 12px;
    z-index: 5;
  }
  .chrome .brand-mini {
    color: #0B0B0D;
    font-weight: 900;
    font-size: 16px;
    letter-spacing: -0.04em;
    display: inline-flex;
    align-items: flex-end;
    gap: 2px;
  }
  .chrome .brand-mini span {
    width: 14px;
    height: 3.5px;
    background: #0A32FF;
    display: inline-block;
    margin-bottom: 3px;
  }
  .chrome .pill {
    background: #0B0B0D;
    color: #FFFFFF;
    padding: 4px 10px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.06em;
  }

  /* ===== SCENE 1: BRAND INTRO (0.0 - 3.6s) ===== */
  #s1 {
    background: #FFFFFF;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
  }
  .s1-grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(to right, rgba(11,11,13,0.035) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(11,11,13,0.035) 1px, transparent 1px);
    background-size: 64px 64px;
  }
  .s1-badge {
    position: absolute;
    top: 40px;
    right: 52px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 0.04em;
    border: 1.5px solid #0B0B0D;
    padding: 7px 14px;
    background: #FFFFFF;
  }
  .s1-badge .dot {
    width: 8px;
    height: 8px;
    background: #0A32FF;
  }
  .s1-wordmark-wrap {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 6px;
    z-index: 2;
  }
  .s1-wordmark {
    font-size: 132px;
    font-weight: 900;
    letter-spacing: -0.055em;
    line-height: 0.92;
    color: #0B0B0D;
  }
  .s1-underscore {
    width: 72px;
    height: 18px;
    background: #0A32FF;
    margin-bottom: 12px;
    transform-origin: left center;
  }
  .s1-sub {
    margin-top: 28px;
    font-size: 26px;
    font-weight: 700;
    color: #1D1D21;
    letter-spacing: -0.01em;
    z-index: 2;
  }
  .s1-sub b { color: #0A32FF; font-weight: 800; }
  .s1-meta {
    margin-top: 22px;
    display: flex;
    align-items: center;
    gap: 18px;
    font-size: 14px;
    font-weight: 600;
    color: #5C5C61;
    z-index: 2;
  }
  .s1-meta .sep {
    width: 4px;
    height: 4px;
    background: #98989D;
    border-radius: 50%;
  }

  /* ===== SCENE 2: CHAOS -> EDITORIAL (3.6 - 8.0s) ===== */
  #s2 { background: #FFFFFF; }
  .s2-wrap {
    position: absolute;
    top: 96px;
    left: 56px;
    right: 56px;
    bottom: 48px;
    display: grid;
    grid-template-columns: 1fr 72px 1.18fr;
    align-items: center;
    gap: 16px;
  }
  .s2-head {
    position: absolute;
    top: 90px;
    left: 56px;
    z-index: 4;
  }
  .s2-kicker {
    font-size: 12px;
    font-weight: 800;
    color: #0A32FF;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .s2-title {
    margin-top: 6px;
    font-size: 36px;
    font-weight: 900;
    letter-spacing: -0.03em;
    line-height: 1.12;
  }
  .s2-underscore {
    width: 34px;
    height: 5px;
    background: #0A32FF;
    margin-top: 10px;
  }
  .s2-left {
    position: relative;
    height: 430px;
    margin-top: 86px;
  }
  .raw-card {
    position: absolute;
    width: 430px;
    background: #F4F1EA;
    border: 1.5px solid #CFCFD2;
    padding: 16px 18px;
  }
  .raw-card .tag {
    display: inline-block;
    font-size: 11px;
    font-weight: 800;
    padding: 2px 7px;
    background: #0B0B0D;
    color: #FFFFFF;
    margin-bottom: 8px;
  }
  .raw-card .t {
    font-size: 16px;
    font-weight: 800;
    color: #1D1D21;
    line-height: 1.3;
  }
  .raw-card .noise {
    margin-top: 6px;
    font-size: 12px;
    color: #6B6B70;
    line-height: 1.45;
  }
  .s2-arrow {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    margin-top: 86px;
    gap: 8px;
  }
  .s2-arrow .bar {
    width: 48px;
    height: 5px;
    background: #0A32FF;
  }
  .s2-arrow .lbl {
    font-size: 11px;
    font-weight: 800;
    color: #0A32FF;
    letter-spacing: 0.08em;
  }
  .s2-right {
    position: relative;
    margin-top: 86px;
    border-top: 2.5px solid #0B0B0D;
    padding-top: 16px;
    background: #FFFFFF;
  }
  .hero-media {
    position: relative;
    width: 100%;
    height: 220px;
    background: linear-gradient(135deg, #10131D 0%, #1B2854 55%, #0A32FF 100%);
    overflow: hidden;
  }
  .hero-media .art-lines {
    position: absolute;
    inset: 0;
    background-image:
      repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 36px),
      repeating-linear-gradient(0deg, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 1px, transparent 1px, transparent 36px);
  }
  .hero-media .art-badge {
    position: absolute;
    top: 18px;
    right: 20px;
    font-size: 12px;
    font-weight: 800;
    color: #FFFFFF;
    letter-spacing: 0.08em;
    border: 1px solid rgba(255,255,255,0.45);
    padding: 4px 10px;
  }
  .hero-media .art-big {
    position: absolute;
    left: 24px;
    top: 42px;
    color: #FFFFFF;
    font-size: 38px;
    font-weight: 900;
    letter-spacing: -0.04em;
    line-height: 1.05;
  }
  .hero-cutout {
    position: absolute;
    left: 0;
    bottom: 0;
    background: #FFFFFF;
    padding: 8px 14px 4px 0;
    font-size: 12px;
    font-weight: 900;
    letter-spacing: 0.08em;
    color: #0A32FF;
  }
  .hero-headline {
    margin-top: 10px;
    font-size: 24px;
    font-weight: 900;
    line-height: 1.22;
    letter-spacing: -0.025em;
    color: #0B0B0D;
  }
  .hero-deck {
    margin-top: 6px;
    font-size: 14px;
    color: #5C5C61;
    line-height: 1.45;
  }
  .story-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 13px 0;
    gap: 16px;
  }
  .story-row .sr-t {
    font-size: 16px;
    font-weight: 800;
    color: #0B0B0D;
    line-height: 1.25;
  }
  .story-row .sr-m {
    font-size: 12px;
    font-weight: 600;
    color: #5C5C61;
    margin-top: 3px;
  }
  .story-row .sr-thumb {
    width: 78px;
    height: 56px;
    flex-shrink: 0;
    background: #F4F1EA;
    border: 1px solid #DEDEDE;
    display: grid;
    place-items: center;
    font-size: 11px;
    font-weight: 900;
    color: #0B0B0D;
  }
  .scan-line {
    position: absolute;
    top: 84px;
    bottom: 40px;
    width: 4px;
    background: #0A32FF;
    box-shadow: 0 0 28px rgba(10,50,255,0.65);
    z-index: 8;
    opacity: 0;
  }

  /* ===== SCENE 3: 3 FEED LAYOUTS (8.0 - 12.8s) ===== */
  #s3 { background: #FFFFFF; }
  .s3-grid {
    position: absolute;
    top: 96px;
    left: 56px;
    right: 56px;
    bottom: 40px;
    display: grid;
    grid-template-columns: 460px 1fr;
    gap: 54px;
    align-items: center;
  }
  .s3-tabs {
    margin-top: 30px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .s3-tab {
    padding: 16px 18px;
    border: 1.5px solid #DEDEDE;
    background: #FFFFFF;
    position: relative;
  }
  .s3-tab.active {
    border-color: #0B0B0D;
    border-left: 5px solid #0A32FF;
    background: #FAFBFD;
  }
  .s3-tab .tn {
    font-size: 19px;
    font-weight: 900;
    color: #0B0B0D;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .s3-tab .tn span {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #0A32FF;
  }
  .s3-tab .td {
    margin-top: 5px;
    font-size: 13.5px;
    color: #5C5C61;
    line-height: 1.45;
  }
  .phone-frame {
    width: 390px;
    height: 550px;
    margin: 0 auto;
    background: #FFFFFF;
    border: 3px solid #0B0B0D;
    border-radius: 34px;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    box-shadow: 18px 18px 0 #F4F1EA;
    overflow: hidden;
  }
  .phone-notch {
    width: 96px;
    height: 16px;
    background: #0B0B0D;
    border-radius: 99px;
    margin: 0 auto 14px;
  }
  .phone-mast {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    border-bottom: 1px solid #DEDEDE;
    padding-bottom: 10px;
    margin-bottom: 12px;
  }
  .phone-mast .pm-logo {
    font-size: 22px;
    font-weight: 900;
    letter-spacing: -0.05em;
    display: flex;
    align-items: flex-end;
    gap: 2px;
  }
  .phone-mast .pm-logo i {
    display: inline-block;
    width: 14px;
    height: 4px;
    background: #0A32FF;
    margin-bottom: 4px;
  }
  .phone-mast .pm-mode {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.08em;
    color: #0A32FF;
  }
  .phone-body {
    flex: 1;
    overflow: hidden;
    position: relative;
  }
  .layout-view {
    position: absolute;
    inset: 0;
    opacity: 0;
  }
  .p-hero-img {
    height: 140px;
    background: linear-gradient(135deg, #0B0B0D, #1B2D7A, #0A32FF);
    position: relative;
  }
  .p-hero-img .cut {
    position: absolute;
    left: 0;
    bottom: 0;
    background: #FFFFFF;
    color: #0A32FF;
    font-size: 10px;
    font-weight: 900;
    padding: 5px 10px 2px 0;
    letter-spacing: 0.08em;
  }
  .p-hero-t {
    font-size: 17px;
    font-weight: 900;
    line-height: 1.24;
    margin-top: 6px;
    color: #0B0B0D;
  }
  .p-row {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 11px 0;
    align-items: center;
  }
  .p-row .prt { font-size: 13.5px; font-weight: 800; line-height: 1.28; color: #0B0B0D; }
  .p-row .prm { font-size: 10.5px; color: #5C5C61; margin-top: 3px; }
  .p-thumb {
    width: 62px;
    height: 46px;
    background: #F4F1EA;
    border: 1px solid #DEDEDE;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    font-size: 9px;
    font-weight: 900;
  }
  .x-item {
    padding: 9px 0;
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  .x-ava {
    width: 32px;
    height: 32px;
    background: #0B0B0D;
    color: #FFFFFF;
    font-weight: 900;
    font-size: 12px;
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }
  .x-txt { font-size: 12.5px; font-weight: 700; line-height: 1.32; color: #0B0B0D; }
  .x-sub { font-size: 10.5px; color: #5C5C61; margin-top: 2px; }
  .m-item {
    padding: 11px 0;
  }
  .m-item .mt { font-size: 14px; font-weight: 800; line-height: 1.3; color: #0B0B0D; }
  .m-item .mm { font-size: 10.5px; color: #0A32FF; font-weight: 700; margin-bottom: 2px; letter-spacing: 0.04em; }

  /* ===== SCENE 4: READER & 3 THEMES (12.8 - 17.2s) ===== */
  #s4 { background: #FFFFFF; }
  .s4-wrap {
    position: absolute;
    inset: 0;
    padding: 88px 72px 48px;
    display: grid;
    grid-template-columns: 380px 1fr;
    gap: 56px;
    align-items: center;
  }
  .s4-theme-chips {
    margin-top: 26px;
    display: flex;
    gap: 10px;
  }
  .t-chip {
    padding: 8px 14px;
    font-size: 12.5px;
    font-weight: 800;
    border: 1.5px solid #CFCFD2;
  }
  .t-chip.active {
    border-color: currentColor;
  }
  .reader-card {
    padding: 36px 40px;
    border: 1.5px solid var(--r-border, #DEDEDE);
    background: var(--r-surface, #FFFFFF);
  }
  .r-eyebrow {
    font-size: 11.5px;
    font-weight: 900;
    letter-spacing: 0.1em;
    color: var(--r-accent, #0A32FF);
  }
  .r-title {
    margin-top: 8px;
    font-size: 30px;
    font-weight: 900;
    line-height: 1.18;
    letter-spacing: -0.025em;
    color: var(--r-ink, #0B0B0D);
  }
  .gist-box {
    margin-top: 22px;
    padding: 18px 20px 18px 22px;
    background: var(--r-bone, #F4F1EA);
    border-left: 4px solid var(--r-accent, #0A32FF);
  }
  .gist-label {
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 0.1em;
    color: var(--r-accent, #0A32FF);
    margin-bottom: 8px;
  }
  .gist-item {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 14.5px;
    font-weight: 600;
    line-height: 1.48;
    color: var(--r-body, #1D1D21);
    margin-bottom: 6px;
  }
  .gist-item i {
    width: 6px;
    height: 6px;
    background: var(--r-ink, #0B0B0D);
    margin-top: 8px;
    flex-shrink: 0;
  }
  .bilingual-p {
    margin-top: 20px;
    font-size: 15px;
    line-height: 1.58;
    color: var(--r-body, #1D1D21);
  }
  .bilingual-en {
    margin-top: 8px;
    font-size: 13.5px;
    line-height: 1.5;
    color: var(--r-meta, #5C5C61);
    padding-left: 12px;
    border-left: 2px solid var(--r-border, #DEDEDE);
  }

  /* ===== SCENE 5: R2 HOT SYNC & CI (17.2 - 21.2s) ===== */
  #s5 { background: #FFFFFF; }
  .s5-wrap {
    position: absolute;
    top: 96px;
    left: 56px;
    right: 56px;
    bottom: 48px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .stats-row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 24px;
    margin-top: 20px;
  }
  .stat-cell {
    border-top: 3px solid #0B0B0D;
    padding-top: 16px;
  }
  .stat-cell.blue { border-top-color: #0A32FF; }
  .stat-num {
    font-size: 56px;
    font-weight: 900;
    letter-spacing: -0.04em;
    line-height: 1.0;
    color: #0B0B0D;
  }
  .stat-cell.blue .stat-num { color: #0A32FF; }
  .stat-lbl {
    margin-top: 8px;
    font-size: 15px;
    font-weight: 800;
    color: #0B0B0D;
  }
  .stat-sub {
    margin-top: 3px;
    font-size: 12.5px;
    color: #5C5C61;
  }
  .pipe-row {
    display: grid;
    grid-template-columns: 1fr 48px 1fr 48px 1fr;
    align-items: center;
    background: #F4F1EA;
    border: 1.5px solid #DEDEDE;
    padding: 28px 32px;
  }
  .pipe-box {
    background: #FFFFFF;
    border: 1.5px solid #0B0B0D;
    padding: 20px 22px;
  }
  .pipe-box.accent {
    background: #0B0B0D;
    color: #FFFFFF;
  }
  .pipe-k {
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 0.1em;
    color: #0A32FF;
  }
  .pipe-box.accent .pipe-k { color: #4D6BFF; }
  .pipe-t {
    margin-top: 6px;
    font-size: 20px;
    font-weight: 900;
  }
  .pipe-d {
    margin-top: 5px;
    font-size: 12.5px;
    color: #5C5C61;
    line-height: 1.45;
  }
  .pipe-box.accent .pipe-d { color: #A0A0A6; }
  .pipe-arrow {
    text-align: center;
    font-size: 26px;
    font-weight: 900;
    color: #0A32FF;
  }

  /* ===== SCENE 6: OUTRO (21.2 - 24.0s) ===== */
  #s6 {
    background: #0B0B0D;
    color: #FFFFFF;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .s6-wordmark {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }
  .s6-wordmark h1 {
    font-size: 124px;
    font-weight: 900;
    letter-spacing: -0.055em;
    line-height: 0.92;
    color: #FFFFFF;
  }
  .s6-wordmark .u {
    width: 68px;
    height: 17px;
    background: #4D6BFF;
    margin-bottom: 11px;
    transform-origin: left center;
  }
  .s6-sub {
    margin-top: 26px;
    font-size: 22px;
    font-weight: 700;
    color: #E6E6EA;
    letter-spacing: 0.04em;
  }
  .s6-url {
    margin-top: 18px;
    font-size: 15px;
    font-weight: 700;
    color: #4D6BFF;
    letter-spacing: 0.04em;
    border-bottom: 2px solid #4D6BFF;
    padding-bottom: 4px;
  }
  .s6-foot {
    position: absolute;
    bottom: 36px;
    font-size: 12.5px;
    color: #85858C;
    letter-spacing: 0.08em;
    font-weight: 600;
  }
</style>
</head>
<body>
<div class="stage" id="stage">

  <!-- SCENE 1 -->
  <section class="scene" id="s1">
    <div class="s1-grid"></div>
    <div class="s1-badge"><span class="dot"></span>494 篇实测入库 · v0.3.0</div>
    <img id="s1-icon" src="assets/icon-yanju.png" alt="作岩居" style="width:108px;height:108px;margin-bottom:22px;z-index:2;filter:drop-shadow(0 14px 28px rgba(181,38,43,0.28));" />
    <div class="s1-wordmark-wrap" id="s1-logo">
      <div class="s1-wordmark">FOLIO</div>
      <div class="s1-underscore" id="s1-u"></div>
    </div>
    <div class="s1-sub" id="s1-sub">作岩居 <b>v0.3.0</b> · 谐音“做研究” · 你的 AI 知识私家报纸</div>
    <div class="s1-meta" id="s1-meta">
      <span>Noon Underscore 设计系统</span>
      <span class="sep"></span>
      <span>3 种信息流布局</span>
      <span class="sep"></span>
      <span>Cloudflare R2 热更新</span>
    </div>
  </section>

  <!-- SCENE 2 -->
  <section class="scene" id="s2">
    <div class="chrome">
      <div class="brand-mini">FOLIO<span></span></div>
      <div>NOON UNDERSCORE · 01 / EDITORIAL REFACTOR</div>
      <div class="pill">v0.3.0</div>
    </div>
    <div class="s2-head" id="s2-head">
      <div class="s2-kicker">FROM CHAOS TO NEWSPRINT</div>
      <div class="s2-title">杂乱的跨平台收藏，重排成报刊级阅读流</div>
      <div class="s2-underscore"></div>
    </div>
    <div class="scan-line" id="s2-scan"></div>
    <div class="s2-wrap">
      <div class="s2-left" id="s2-left">
        <div class="raw-card" style="top:16px; left:6px; transform:rotate(-2.5deg);">
          <span class="tag">小红书 · 截断</span>
          <div class="t">RL 训练死活不涨分？别再甩锅数据了...</div>
          <div class="noise">展开全文 · 多图无 OCR · #AIGC #论文笔记 · 收藏吃灰</div>
        </div>
        <div class="raw-card" style="top:148px; left:28px; transform:rotate(1.8deg);">
          <span class="tag">X / TWITTER · EN</span>
          <div class="t">Why RLVR is reshaping post-training efficiency... (1/8)</div>
          <div class="noise">Show more · Quoted thread · 英文长推缺乏对照翻译</div>
        </div>
        <div class="raw-card" style="top:284px; left:0px; transform:rotate(-1.2deg);">
          <span class="tag">ARXIV · PDF</span>
          <div class="t">Flow-GRPO: Training Flow Matching Models via Online RL</div>
          <div class="noise">双栏排版手机难以阅读 · 公式与核心结论淹没在正文</div>
        </div>
      </div>
      <div class="s2-arrow" id="s2-arrow">
        <div class="bar"></div>
        <div class="lbl">FOLIO</div>
      </div>
      <div class="s2-right" id="s2-right">
        <div class="hero-media">
          <div class="art-lines"></div>
          <div class="art-badge">FEATURE · 强化学习</div>
          <div class="art-big">Flow-GRPO &amp;<br/>RLVR 精读</div>
          <div class="hero-cutout">DEEP READ · ARXIV / X</div>
        </div>
        <div class="hero-headline">为什么在线强化学习正在重塑生成模型后训练</div>
        <div class="hero-deck">无边框头条卡片、直角满幅封面与左下角纸面切口眉标，信息密度与呼吸感平衡。</div>
        <div class="dotted-rule" style="margin-top:14px;"></div>
        <div class="story-row">
          <div>
            <div class="sr-t">RL 训练不涨分？从 Reward Contract 开始排查</div>
            <div class="sr-m">小红书 · RL&amp;Reward · 完整正文 + OCR</div>
          </div>
          <div class="sr-thumb">RL</div>
        </div>
        <div class="dotted-rule"></div>
        <div class="story-row">
          <div>
            <div class="sr-t">Tiny LoRA 引用链计算：模型是否太早停想？</div>
            <div class="sr-m">小红书 · 可解释性 · 5 分钟精读</div>
          </div>
          <div class="sr-thumb">LoRA</div>
        </div>
      </div>
    </div>
  </section>

  <!-- SCENE 3 -->
  <section class="scene" id="s3">
    <div class="chrome">
      <div class="brand-mini">FOLIO<span></span></div>
      <div>SETTINGS · 02 / 3 FEED LAYOUTS</div>
      <div class="pill">REAL-TIME</div>
    </div>
    <div class="s3-grid">
      <div>
        <div class="s2-kicker">THREE READING RHYTHMS</div>
        <div class="s2-title">全新设置中心：<br/>三种信息流布局实时切换</div>
        <div class="s2-underscore"></div>
        <div class="s3-tabs">
          <div class="s3-tab" id="tab-ed">
            <div class="tn">报纸精编 Editorial <span>DEFAULT</span></div>
            <div class="td">头条满幅封面 + 圆点分割线故事行，还原纸媒头版秩序。</div>
          </div>
          <div class="s3-tab" id="tab-cp">
            <div class="tn">X 紧凑流 Compact <span>HIGH DENSITY</span></div>
            <div class="td">极简行距与左对齐标识，一屏高速扫读更多技术动态。</div>
          </div>
          <div class="s3-tab" id="tab-mn">
            <div class="tn">纯文速览 Minimal <span>ZERO NOISE</span></div>
            <div class="td">隐藏全部封面缩略图，仅保留来源标与标题，专注核心观点。</div>
          </div>
        </div>
      </div>
      <div>
        <div class="phone-frame">
          <div class="phone-notch"></div>
          <div class="phone-mast">
            <div class="pm-logo">FOLIO<i></i></div>
            <div class="pm-mode" id="phone-mode-lbl">EDITORIAL</div>
          </div>
          <div class="phone-body">
            <!-- Editorial -->
            <div class="layout-view" id="lv-ed">
              <div class="p-hero-img"><div class="cut">RL &amp; REWARD · 精读</div></div>
              <div class="p-hero-t">Flow-GRPO：把在线 RL 引入 Flow Matching 生成</div>
              <div class="dotted-rule" style="margin:10px 0;"></div>
              <div class="p-row">
                <div>
                  <div class="prt">RL 训练不涨分？别再甩锅数据</div>
                  <div class="prm">小红书 · 4 分钟 · 已精排</div>
                </div>
                <div class="p-thumb">XHS</div>
              </div>
              <div class="dotted-rule"></div>
              <div class="p-row">
                <div>
                  <div class="prt">Tiny LoRA 延长引用链计算深度</div>
                  <div class="prm">小红书 · 可解释性 · 5 分钟</div>
                </div>
                <div class="p-thumb">LoRA</div>
              </div>
              <div class="dotted-rule"></div>
              <div class="p-row">
                <div>
                  <div class="prt">元认知错误：模型不知道自己不知道</div>
                  <div class="prm">小红书 · 随想与经验 · 3 分钟</div>
                </div>
                <div class="p-thumb">META</div>
              </div>
            </div>
            <!-- Compact -->
            <div class="layout-view" id="lv-cp">
              <div class="x-item">
                <div class="x-ava">X</div>
                <div>
                  <div class="x-txt">Flow-GRPO: Online RL for Flow Matching Models</div>
                  <div class="x-sub">arXiv · 2505.05470 · 双语已对照</div>
                </div>
              </div>
              <div class="dotted-rule"></div>
              <div class="x-item">
                <div class="x-ava" style="background:#0A32FF;">R</div>
                <div>
                  <div class="x-txt">RL 训练死活不涨分？检查 Reward Contract 链路</div>
                  <div class="x-sub">小红书 · RL&amp;Reward · 4 min</div>
                </div>
              </div>
              <div class="dotted-rule"></div>
              <div class="x-item">
                <div class="x-ava">T</div>
                <div>
                  <div class="x-txt">Transformers Stop Thinking Too Early, Tiny LoRA Fixes It</div>
                  <div class="x-sub">小红书 · 可解释性 · 5 min</div>
                </div>
              </div>
              <div class="dotted-rule"></div>
              <div class="x-item">
                <div class="x-ava" style="background:#0A32FF;">G</div>
                <div>
                  <div class="x-txt">谷歌发现「元认知错误」：高置信度幻觉的根因</div>
                  <div class="x-sub">小红书 · 随想与经验 · 3 min</div>
                </div>
              </div>
              <div class="dotted-rule"></div>
              <div class="x-item">
                <div class="x-ava">O</div>
                <div>
                  <div class="x-txt">后训练重心为何正从 RL 转向 On-Policy Distillation</div>
                  <div class="x-sub">小红书 · OPD-LIKE · 6 min</div>
                </div>
              </div>
            </div>
            <!-- Minimal -->
            <div class="layout-view" id="lv-mn">
              <div class="m-item">
                <div class="mm">ARXIV · 2505.05470</div>
                <div class="mt">Flow-GRPO: Training Flow Matching Models via Online RL</div>
              </div>
              <div class="dotted-rule"></div>
              <div class="m-item">
                <div class="mm">XHS · RL &amp; REWARD</div>
                <div class="mt">RL 训练死活不涨分？从奖励契约开始系统性排查</div>
              </div>
              <div class="dotted-rule"></div>
              <div class="m-item">
                <div class="mm">XHS · 可解释性</div>
                <div class="mt">Tiny LoRA 引用链计算：模型是否太早停止思考</div>
              </div>
              <div class="dotted-rule"></div>
              <div class="m-item">
                <div class="mm">XHS · 随想与经验</div>
                <div class="mt">谷歌发现「元认知错误」模型缺陷的工程启示</div>
              </div>
              <div class="dotted-rule"></div>
              <div class="m-item">
                <div class="mm">XHS · OPD-LIKE</div>
                <div class="mt">后训练重心转向 On-Policy Distillation 的三大原因</div>
              </div>
              <div class="dotted-rule"></div>
              <div class="m-item">
                <div class="mm">X THREAD · EN/ZH</div>
                <div class="mt">Scaling Laws for Agentic Search &amp; Tool Use</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- SCENE 4 -->
  <section class="scene" id="s4">
    <div class="chrome" id="s4-chrome">
      <div class="brand-mini" id="s4-brand">FOLIO<span></span></div>
      <div>READER · 03 / GIST BOX &amp; 3 THEMES</div>
      <div class="pill" id="s4-pill">PAPER</div>
    </div>
    <div class="s4-wrap">
      <div>
        <div class="s2-kicker" id="s4-kicker">FOCUSED READING</div>
        <div class="s2-title" id="s4-title">三套护眼主题 ×<br/>4px 蓝边摘要盒</div>
        <div class="s2-underscore" id="s4-u"></div>
        <p id="s4-desc" style="margin-top:16px;font-size:15px;line-height:1.6;">
          纯白新闻纸、暖骨羊皮纸、深邃墨黑夜读模式自由切换；英文推文与论文自动附带双语对照和高亮笔记入口。
        </p>
        <div class="s4-theme-chips">
          <div class="t-chip" id="tc-paper">Paper 纸白</div>
          <div class="t-chip" id="tc-sepia">Sepia 暖骨</div>
          <div class="t-chip" id="tc-dark">Charcoal 墨黑</div>
        </div>
      </div>
      <div class="reader-card" id="reader-card">
        <div class="r-eyebrow">DEEP READ · ARXIV / 2505.05470</div>
        <div class="r-title">Flow-GRPO：把在线强化学习引入 Flow Matching</div>
        <div class="gist-box">
          <div class="gist-label">THE GIST · 核心摘要</div>
          <div class="gist-item"><i></i><span>通过 SDE 等价变换将确定性 ODE 转为随机采样，解锁组内相对优势估计。</span></div>
          <div class="gist-item"><i></i><span>在文本渲染与组合指令任务上显著提升准确率，同时保持低 KL 散度偏移。</span></div>
          <div class="gist-item"><i></i><span>去噪步数降低策略支持高效训练，工程成本远低于传统扩散微调。</span></div>
        </div>
        <div class="bilingual-p">
          在线强化学习通过奖励信号直接优化生成分布，而无需依赖静态高质量图像对。
        </div>
        <div class="bilingual-en">
          Online RL directly optimizes the generative distribution via reward signals without relying on static high-quality image pairs.
        </div>
      </div>
    </div>
  </section>

  <!-- SCENE 5 -->
  <section class="scene" id="s5">
    <div class="chrome">
      <div class="brand-mini">FOLIO<span></span></div>
      <div>CLOUD SYNC · 04 / R2 HOT UPDATE &amp; CI</div>
      <div class="pill">ZERO REBUILD</div>
    </div>
    <div class="s5-wrap">
      <div>
        <div class="s2-kicker">LIVE CORPUS &amp; EDGE DELIVERY</div>
        <div class="s2-title">494 篇真实知识库，免重装 APK 全球热更新</div>
        <div class="s2-underscore"></div>
        <div class="stats-row" id="s5-stats">
          <div class="stat-cell blue">
            <div class="stat-num" id="cnt-total">494</div>
            <div class="stat-lbl">真实入库文档</div>
            <div class="stat-sub">零重复 URL · 严格审计</div>
          </div>
          <div class="stat-cell">
            <div class="stat-num">443</div>
            <div class="stat-lbl">小红书收藏笔记</div>
            <div class="stat-sub">223 正文 · 217 视频已归类</div>
          </div>
          <div class="stat-cell">
            <div class="stat-num">49</div>
            <div class="stat-lbl">X / Twitter 书签</div>
            <div class="stat-sub">长推展开 · 双语阅读</div>
          </div>
          <div class="stat-cell">
            <div class="stat-num">188<span style="font-size:28px;">MB</span></div>
            <div class="stat-lbl">R2 桶当前占用</div>
            <div class="stat-sub">远低于 10 GB 免费额度</div>
          </div>
        </div>
      </div>
      <div class="pipe-row" id="s5-pipe">
        <div class="pipe-box">
          <div class="pipe-k">01 · INGEST &amp; AUDIT</div>
          <div class="pipe-t">本地零依赖抓取引擎</div>
          <div class="pipe-d">CDP 无额度补抓 + 截断/句尾标点严格审计脚本</div>
        </div>
        <div class="pipe-arrow">→</div>
        <div class="pipe-box accent">
          <div class="pipe-k">02 · CLOUDFLARE R2</div>
          <div class="pipe-t">feed.json 边缘热更新</div>
          <div class="pipe-d">img.jackeylove.me 全球 CDN 秒级分发，内容更新免重建 App</div>
        </div>
        <div class="pipe-arrow">→</div>
        <div class="pipe-box">
          <div class="pipe-k">03 · GITHUB ACTIONS</div>
          <div class="pipe-t">自动云端打包 APK</div>
          <div class="pipe-d">推 Tag 即自动构建 arm64/armeabi 真机 Release APK</div>
        </div>
      </div>
    </div>
  </section>

  <!-- SCENE 6 -->
  <section class="scene" id="s6">
    <img src="assets/icon-yanju.png" alt="作岩居" style="width:92px;height:92px;margin-bottom:20px;" />
    <div class="s6-wordmark" id="s6-logo">
      <h1>FOLIO</h1>
      <div class="u" id="s6-u"></div>
    </div>
    <div class="s6-sub" id="s6-sub">作岩居 v0.3.0 · 做研究 · ANDROID &amp; WEB</div>
    <div class="s6-url" id="s6-url">github.com/jackeyloveseven/folio</div>
    <div class="s6-foot">NOON UNDERSCORE EDITION · CLOUDFLARE R2 READY · MIT</div>
  </section>

</div>

<script>
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function easeOutCubic(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }
function easeInOutCubic(t) {
  t = clamp(t, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
function lerp(a, b, t) { return a + (b - a) * t; }
function lerpHex(c1, c2, t) {
  t = clamp(t, 0, 1);
  const a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
}
function fadeWindow(t, start, end, fi = 0.28, fo = 0.28) {
  if (t < start || t > end) return 0;
  if (t < start + fi) return easeOutCubic((t - start) / fi);
  if (t > end - fo) return easeOutCubic((end - t) / fo);
  return 1;
}

window.setTime = function(t) {
  // Scene visibilities
  const o1 = fadeWindow(t, 0.0, 3.7, 0.15, 0.35);
  const o2 = fadeWindow(t, 3.45, 8.1, 0.32, 0.35);
  const o3 = fadeWindow(t, 7.85, 12.9, 0.32, 0.35);
  const o4 = fadeWindow(t, 12.65, 17.3, 0.32, 0.35);
  const o5 = fadeWindow(t, 17.05, 21.3, 0.32, 0.35);
  const o6 = fadeWindow(t, 21.05, 24.1, 0.35, 0.01);

  document.getElementById("s1").style.opacity = o1;
  document.getElementById("s2").style.opacity = o2;
  document.getElementById("s3").style.opacity = o3;
  document.getElementById("s4").style.opacity = o4;
  document.getElementById("s5").style.opacity = o5;
  document.getElementById("s6").style.opacity = o6;

  // Scene 1 animation
  const p1Logo = easeOutCubic(t / 0.75);
  document.getElementById("s1-logo").style.transform = `translateY(${lerp(28, 0, p1Logo)}px) scale(${lerp(0.95, 1, p1Logo)})`;
  const p1U = easeOutCubic((t - 0.32) / 0.55);
  document.getElementById("s1-u").style.transform = `scaleX(${p1U})`;
  const p1Sub = easeOutCubic((t - 0.72) / 0.55);
  document.getElementById("s1-sub").style.opacity = p1Sub;
  document.getElementById("s1-sub").style.transform = `translateY(${lerp(16, 0, p1Sub)}px)`;
  const p1Meta = easeOutCubic((t - 1.05) / 0.55);
  document.getElementById("s1-meta").style.opacity = p1Meta;

  // Scene 2 animation
  const t2 = t - 3.6;
  const p2L = easeOutCubic(t2 / 0.6);
  document.getElementById("s2-left").style.opacity = clamp(p2L, 0, 1);
  document.getElementById("s2-left").style.transform = `translateX(${lerp(-24, 0, p2L)}px)`;
  const p2Scan = clamp((t2 - 0.75) / 1.05, 0, 1);
  const scan = document.getElementById("s2-scan");
  scan.style.opacity = p2Scan > 0 && p2Scan < 1 ? Math.sin(p2Scan * Math.PI) : 0;
  scan.style.left = `${lerp(40, 1210, easeInOutCubic(p2Scan))}px`;
  const p2Arr = easeOutCubic((t2 - 0.9) / 0.5);
  document.getElementById("s2-arrow").style.opacity = p2Arr;
  const p2R = easeOutCubic((t2 - 1.15) / 0.7);
  document.getElementById("s2-right").style.opacity = p2R;
  document.getElementById("s2-right").style.transform = `translateY(${lerp(24, 0, p2R)}px)`;

  // Scene 3: 3 layouts switching
  const t3 = t - 8.0;
  const mode = t3 < 1.65 ? 0 : (t3 < 3.25 ? 1 : 2);
  document.getElementById("tab-ed").className = "s3-tab" + (mode === 0 ? " active" : "");
  document.getElementById("tab-cp").className = "s3-tab" + (mode === 1 ? " active" : "");
  document.getElementById("tab-mn").className = "s3-tab" + (mode === 2 ? " active" : "");
  document.getElementById("phone-mode-lbl").textContent = ["EDITORIAL", "COMPACT · X", "MINIMAL"][mode];
  document.getElementById("lv-ed").style.opacity = mode === 0 ? 1 : 0;
  document.getElementById("lv-cp").style.opacity = mode === 1 ? 1 : 0;
  document.getElementById("lv-mn").style.opacity = mode === 2 ? 1 : 0;

  // Scene 4: 3 themes smooth transition
  const t4 = t - 12.8;
  let bg = "#FFFFFF", surf = "#FFFFFF", bone = "#F4F1EA", ink = "#0B0B0D", body = "#1D1D21", meta = "#5C5C61", border = "#DEDEDE", accent = "#0A32FF", pill = "PAPER";
  if (t4 >= 1.25 && t4 < 2.6) {
    const k = easeInOutCubic((t4 - 1.25) / 0.55);
    bg = lerpHex("#FFFFFF", "#F4F1EA", k);
    surf = lerpHex("#FFFFFF", "#FBF8F1", k);
    bone = lerpHex("#F4F1EA", "#EAE3D2", k);
    border = lerpHex("#DEDEDE", "#D6CCB5", k);
    pill = "SEPIA";
  } else if (t4 >= 2.6) {
    const k = easeInOutCubic((t4 - 2.6) / 0.55);
    bg = lerpHex("#F4F1EA", "#0B0B0D", k);
    surf = lerpHex("#FBF8F1", "#151518", k);
    bone = lerpHex("#EAE3D2", "#1E1D1A", k);
    ink = lerpHex("#0B0B0D", "#FFFFFF", k);
    body = lerpHex("#1D1D21", "#E6E6EA", k);
    meta = lerpHex("#5C5C61", "#A0A0A6", k);
    border = lerpHex("#D6CCB5", "#2E2E33", k);
    accent = lerpHex("#0A32FF", "#4D6BFF", k);
    pill = "CHARCOAL";
  }
  const s4 = document.getElementById("s4");
  s4.style.background = bg;
  s4.style.color = ink;
  s4.style.setProperty("--r-surface", surf);
  s4.style.setProperty("--r-bone", bone);
  s4.style.setProperty("--r-ink", ink);
  s4.style.setProperty("--r-body", body);
  s4.style.setProperty("--r-meta", meta);
  s4.style.setProperty("--r-border", border);
  s4.style.setProperty("--r-accent", accent);
  document.getElementById("s4-chrome").style.borderBottomColor = border;
  document.getElementById("s4-chrome").style.color = meta;
  document.getElementById("s4-brand").style.color = ink;
  document.getElementById("s4-brand").querySelector("span").style.background = accent;
  document.getElementById("s4-kicker").style.color = accent;
  document.getElementById("s4-u").style.background = accent;
  document.getElementById("s4-desc").style.color = meta;
  const pEl = document.getElementById("s4-pill");
  pEl.textContent = pill;
  pEl.style.background = ink;
  pEl.style.color = bg;
  document.getElementById("tc-paper").className = "t-chip" + (pill === "PAPER" ? " active" : "");
  document.getElementById("tc-sepia").className = "t-chip" + (pill === "SEPIA" ? " active" : "");
  document.getElementById("tc-dark").className = "t-chip" + (pill === "CHARCOAL" ? " active" : "");

  // Scene 5 animation
  const t5 = t - 17.2;
  const p5 = easeOutCubic(t5 / 0.8);
  document.getElementById("cnt-total").textContent = Math.round(lerp(320, 494, p5));
  const p5Pipe = easeOutCubic((t5 - 0.5) / 0.65);
  document.getElementById("s5-pipe").style.opacity = p5Pipe;
  document.getElementById("s5-pipe").style.transform = `translateY(${lerp(22, 0, p5Pipe)}px)`;

  // Scene 6 outro
  const t6 = t - 21.2;
  const p6 = easeOutCubic(t6 / 0.65);
  document.getElementById("s6-logo").style.transform = `scale(${lerp(0.92, 1, p6)})`;
  document.getElementById("s6-u").style.transform = `scaleX(${easeOutCubic((t6 - 0.25) / 0.5)})`;
  document.getElementById("s6-sub").style.opacity = easeOutCubic((t6 - 0.45) / 0.5);
  document.getElementById("s6-url").style.opacity = easeOutCubic((t6 - 0.65) / 0.5);
};

window.setTime(0);
</script>
</body>
</html>
"""


def synthesize_audio(wav_path: Path) -> None:
    """Create a warm, minimal electric-piano chord pad + subtle transition ticks."""
    n = int(SAMPLE_RATE * DURATION_S)
    t = np.linspace(0, DURATION_S, n, endpoint=False, dtype=np.float64)
    left = np.zeros(n, dtype=np.float64)
    right = np.zeros(n, dtype=np.float64)

    # Soft chord progression aligned with the 6 scenes (C -> Am7 -> Fmaj7 -> G6 -> Cmaj9 -> C)
    chords = [
        (0.0, 3.6, [261.63, 329.63, 392.00, 493.88]),
        (3.6, 8.0, [220.00, 261.63, 329.63, 392.00]),
        (8.0, 12.8, [174.61, 261.63, 329.63, 440.00]),
        (12.8, 17.2, [196.00, 246.94, 329.63, 392.00]),
        (17.2, 21.2, [261.63, 329.63, 392.00, 587.33]),
        (21.2, 24.0, [130.81, 261.63, 329.63, 392.00]),
    ]

    for start, end, freqs in chords:
        mask = (t >= start) & (t < end)
        lt = t[mask] - start
        dur = end - start
        env = np.minimum(1.0, lt / 0.35) * np.exp(-lt / (dur * 0.95))
        fade_out = np.clip((dur - lt) / 0.35, 0.0, 1.0)
        env = env * fade_out
        for i, f in enumerate(freqs):
            tone = (
                0.68 * np.sin(2 * math.pi * f * lt)
                + 0.16 * np.sin(2 * math.pi * f * 2 * lt) * np.exp(-lt * 1.4)
                + 0.05 * np.sin(2 * math.pi * f * 3 * lt) * np.exp(-lt * 2.5)
            )
            pan = 0.35 + 0.3 * (i / max(1, len(freqs) - 1))
            left[mask] += tone * env * (1.0 - pan * 0.45) * 0.13
            right[mask] += tone * env * (0.55 + pan * 0.45) * 0.13

    # Subtle scene transition chimes
    for ts in [0.35, 3.6, 8.0, 9.65, 11.25, 12.8, 14.05, 15.4, 17.2, 21.2]:
        mask = (t >= ts) & (t < ts + 0.18)
        lt = t[mask] - ts
        ping = np.sin(2 * math.pi * 659.25 * lt) * np.exp(-lt * 22.0) * 0.045
        left[mask] += ping
        right[mask] += ping

    # Master fade in/out
    master = np.clip(t / 0.25, 0.0, 1.0) * np.clip((DURATION_S - t) / 0.65, 0.0, 1.0)
    left = np.clip(left * master, -0.95, 0.95)
    right = np.clip(right * master, -0.95, 0.95)

    stereo = np.stack([left, right], axis=1)
    pcm = (stereo * 32767.0).astype(np.int16)

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm.tobytes())


def main() -> None:
    OUT_VIDEO.parent.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="folio-intro-"))
    frames_dir = tmp_dir / "frames"
    frames_dir.mkdir(parents=True, exist_ok=True)
    wav_path = tmp_dir / "audio.wav"
    html_path = tmp_dir / "scene.html"
    icon_src = ROOT / "docs" / "assets" / "icon-yanju.png"
    scene_html = SCENE_HTML
    if icon_src.exists():
        import base64
        b64 = base64.b64encode(icon_src.read_bytes()).decode("ascii")
        scene_html = scene_html.replace("assets/icon-yanju.png", f"data:image/png;base64,{b64}")
    html_path.write_text(scene_html, encoding="utf-8")

    try:
        print(f"[1/3] Synthesizing audio ({DURATION_S}s)...")
        synthesize_audio(wav_path)

        print(f"[2/3] Rendering {TOTAL_FRAMES} frames at 1920x1080 via Playwright...")
        with sync_playwright() as p:
            exe_candidates = [
                r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            ]
            exe_path = next((c for c in exe_candidates if os.path.exists(c)), None)
            browser = p.chromium.launch(executable_path=exe_path) if exe_path else p.chromium.launch()
            context = browser.new_context(
                viewport={"width": 1280, "height": 720},
                device_scale_factor=1.5,
            )
            page = context.new_page()
            page.goto(html_path.as_uri(), wait_until="load")
            page.wait_for_timeout(150)

            poster_frame = int(FPS * 1.9)
            for i in range(TOTAL_FRAMES):
                ts = i / FPS
                page.evaluate(f"window.setTime({ts:.4f})")
                frame_file = frames_dir / f"frame_{i:04d}.png"
                page.screenshot(path=str(frame_file))
                if i == poster_frame:
                    page.screenshot(
                        path=str(OUT_POSTER),
                        type="jpeg",
                        quality=92,
                    )
                if (i + 1) % 96 == 0 or i == TOTAL_FRAMES - 1:
                    print(f"   rendered {i + 1}/{TOTAL_FRAMES} frames")

            browser.close()

        print("[3/3] Encoding MP4 with FFmpeg...")
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        cmd = [
            ffmpeg,
            "-y",
            "-framerate",
            str(FPS),
            "-i",
            str(frames_dir / "frame_%04d.png"),
            "-i",
            str(wav_path),
            "-c:v",
            "libx264",
            "-crf",
            "22",
            "-preset",
            "medium",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-shortest",
            str(OUT_VIDEO),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            print(res.stderr[-2000:])
            raise RuntimeError(f"FFmpeg failed with code {res.returncode}")

        print(
            f"Done!\n  Video:  {OUT_VIDEO} ({OUT_VIDEO.stat().st_size / 1024 / 1024:.2f} MB)\n"
            f"  Poster: {OUT_POSTER} ({OUT_POSTER.stat().st_size / 1024:.1f} KB)"
        )
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
