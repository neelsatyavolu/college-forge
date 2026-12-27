"""Estimate every program's outcomes at every school from what College Scorecard publishes.

A program is one school x 4-digit CIP, bachelor's level. Its outcome at each horizon (years after graduating)
is measured against the national figure for the same major:

    theta[school, program] = mean + school effect + field effect + program effect      (each a vector over horizons)
    published figure       = theta + sampling noise (smaller for bigger programs)

The spreads of the three effects and the noise scale are estimated from all U.S. colleges by EM, so nothing is
tuned by hand. A figure the government withholds simply has no observation: its estimate then comes from the
same school's other years, related majors and other majors, with a wider error. It is never set low or high.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

MEDIAN_VAR = np.pi / 2  # sampling variance of a median relative to a mean, normal data


@dataclass
class School:
    """One school's programs. y, noise: programs x horizons (nan where not published)."""
    fields: np.ndarray            # field index of each program
    y: np.ndarray
    noise: np.ndarray             # sampling variance of y before the noise scale
    weights: np.ndarray | None = None  # program shares of graduates, for the school-wide figure
    wide: np.ndarray | None = None     # school-wide figure minus what its mix of majors predicts, per horizon


@dataclass
class Params:
    mean: np.ndarray
    school: np.ndarray            # H x H covariances
    field: np.ndarray
    program: np.ndarray
    scale: float                  # multiplies the sampling variance
    wide_mean: np.ndarray
    wide_var: np.ndarray


def start(h: int, spread: float) -> Params:
    eye = np.full((h, h), 0.5) + 0.5 * np.eye(h)
    v = spread ** 2
    return Params(np.zeros(h), eye * v, eye * v * 0.3, eye * v * 0.5, 1.0, np.zeros(h), np.full(h, v))


def posterior(s: School, p: Params, cov: bool = True):
    """(theta mean, theta covariance, latent mean, latent covariance, layout) for one school."""
    k, h = s.y.shape
    fields, f_of = np.unique(s.fields, return_inverse=True)
    g = len(fields)
    units = 1 + g + k             # latent H-vectors: school, fields, programs
    prior = np.zeros((units * h, units * h))
    for i in range(units):
        c = p.school if i == 0 else p.field if i <= g else p.program
        prior[i * h:(i + 1) * h, i * h:(i + 1) * h] = c
    link = np.zeros((k, units))   # theta = link @ units
    link[:, 0] = 1
    link[np.arange(k), 1 + f_of] = 1
    link[np.arange(k), 1 + g + np.arange(k)] = 1
    L = np.kron(link, np.eye(h))
    seen = np.isfinite(s.y).ravel()
    Z, r, n = L[seen], (s.y - p.mean).ravel()[seen], p.scale * s.noise.ravel()[seen]
    if s.wide is not None:
        ok = np.isfinite(s.wide)
        W = np.kron(s.weights @ link, np.eye(h))[ok]
        Z, r, n = np.vstack([Z, W]), np.r_[r, (s.wide - p.mean - p.wide_mean)[ok]], np.r_[n, p.wide_var[ok]]
    if len(r):
        PZ = prior @ Z.T
        V = Z @ PZ + np.diag(n)
        K = np.linalg.solve(V, PZ.T).T
        m, C = K @ r, prior - K @ PZ.T
    else:
        m, C = np.zeros(units * h), prior
    theta = (L @ m).reshape(k, h) + p.mean
    return theta, (L @ C @ L.T if cov else None), m, C, (L, g)


def fit(schools: list[School], h: int, spread: float, rounds: int = 80, tol: float = 5e-4) -> Params:
    p = start(h, spread)
    for _ in range(rounds):
        S, F, U = np.zeros((h, h)), np.zeros((h, h)), np.zeros((h, h))
        ns = nf = nu = 0
        res = np.zeros(h); nres = np.zeros(h)
        sq = cnt = 0.0
        wd, wv, wn = np.zeros(h), np.zeros(h), np.zeros(h)
        for s in schools:
            theta, T, m, C, (L, g) = posterior(s, p)
            k = len(s.y)
            for i in range(1 + g + k):
                a = slice(i * h, (i + 1) * h)
                M = np.outer(m[a], m[a]) + C[a, a]
                if i == 0: S += M; ns += 1
                elif i <= g: F += M; nf += 1
                else: U += M; nu += 1
            seen = np.isfinite(s.y)
            e = np.where(seen, s.y - theta, 0)
            tv = np.diag(T).reshape(k, h)
            w = np.where(seen, 1 / np.where(seen, s.noise, 1), 0)
            sq += (w * (e ** 2 + tv))[seen].sum(); cnt += seen.sum()
            res += (w * e).sum(0); nres += w.sum(0)
            if s.wide is not None:
                ok = np.isfinite(s.wide)
                W = np.kron(s.weights[None, :], np.eye(h))
                d = np.where(ok, s.wide - s.weights @ theta, 0)
                v = np.diag(W @ T @ W.T)
                wd += d; wv += np.where(ok, (d - p.wide_mean) ** 2 + v, 0); wn += ok
        q = Params(p.mean + res / np.maximum(nres, 1e-9), S / ns, F / nf, U / nu, max(sq / cnt, 0.05),
                   wd / np.maximum(wn, 1), np.maximum(wv / np.maximum(wn, 1), 1e-4) if wn.any() else p.wide_var)
        step = max(np.abs(q.school - p.school).max(), np.abs(q.program - p.program).max(), np.abs(q.field - p.field).max(), np.abs(q.mean - p.mean).max(),
                   np.abs(q.wide_mean - p.wide_mean).max(), np.abs(q.wide_var - p.wide_var).max(), abs(q.scale - p.scale) * spread ** 2)
        p = q
        if step < tol * spread:
            return p
    print(f"fit: stopped after {rounds} rounds with a last change of {step:.5f}")
    return p
