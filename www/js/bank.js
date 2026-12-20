/**
 * 100% Halal Islami Bank Community Welfare Desk — Qard al-Hasan (Zero Riba).
 *
 * Strict Fiqh al-Mu'amalat invariants:
 *  - 0% interest, 0% profit markup, 0 late-payment penalty fees.
 *  - totalRepayable === principalBorrowed (dollar-for-dollar / taka-for-taka).
 *  - Fixed 10 in-game day maturity term (QARD_MATURITY_DAYS = 10).
 *  - Automatic equal daily principal installments (principal / 10) on Morning ticks,
 *    with voluntary early installment or full payoff anytime.
 *  - Missing an installment adds ZERO penalty; unpaid balance remains due before Day 10.
 *  - Insolvency occurs if Day 10 expires with unpaid principal that funds cannot cover,
 *    if funds < 0 while holding an active loan, or if emergency rescue is declined.
 */

import { QARD_MATURITY_DAYS } from './config.js';

export const BANK_STATUS = Object.freeze({
  NONE: 'none',
  ACTIVE: 'active',
  REPAID: 'repaid',
  DEFAULTED: 'defaulted',
});

function round2(n) {
  return Math.round(n * 100) / 100;
}

function cloneLoan(loan) {
  if (!loan) return null;
  return { ...loan };
}

export function createBankState(options = {}) {
  const facilityAmount = Math.max(3000, Math.min(8000, Math.round(options.scenarioFacilityAmount ?? 3000)));
  const voluntaryOptions = Array.isArray(options.voluntaryOptions) && options.voluntaryOptions.length > 0
    ? options.voluntaryOptions.map((v) => Math.round(v))
    : [Math.round(facilityAmount * 0.5), facilityAmount];

  return {
    scenarioFacilityAmount: facilityAmount,
    voluntaryOptions,
    activeLoan: options.activeLoan ? cloneLoan(options.activeLoan) : null,
    frozen: Boolean(options.frozen),
    defaultReason: options.defaultReason || null,
    loanHistory: Array.isArray(options.loanHistory) ? options.loanHistory.map(cloneLoan) : [],
    nextLoanSeq: Math.max(1, Math.floor(options.nextLoanSeq ?? 1)),
  };
}

export class IslamiBank {
  constructor(initialOptions = {}) {
    this.state = createBankState(initialOptions);
  }

  getState() {
    return {
      ...this.state,
      voluntaryOptions: [...this.state.voluntaryOptions],
      activeLoan: cloneLoan(this.state.activeLoan),
      loanHistory: this.state.loanHistory.map(cloneLoan),
    };
  }

  loadState(saved) {
    this.state = createBankState(saved || {});
    return this.getState();
  }

  serializeState() {
    return this.getState();
  }

  configureScenario({ facilityAmount = 3000, voluntaryOptions = null } = {}) {
    const clamped = Math.max(3000, Math.min(8000, Math.round(facilityAmount)));
    this.state.scenarioFacilityAmount = clamped;
    this.state.voluntaryOptions =
      Array.isArray(voluntaryOptions) && voluntaryOptions.length > 0
        ? voluntaryOptions.map((v) => Math.round(v))
        : [Math.round(clamped * 0.5), clamped];
  }

  hasActiveLoan() {
    return Boolean(
      this.state.activeLoan && this.state.activeLoan.status === BANK_STATUS.ACTIVE
    );
  }

  isFrozen() {
    return Boolean(this.state.frozen);
  }

  canTakeLoan() {
    return !this.hasActiveLoan() && !this.isFrozen();
  }

  getEmergencyAmount() {
    return this.state.scenarioFacilityAmount;
  }

  getVoluntaryOptions() {
    return [...this.state.voluntaryOptions];
  }

  takeLoan(simState, amount, { isEmergency = false, dayStamp = 0 } = {}) {
    if (!simState || !this.canTakeLoan()) {
      return { ok: false, reason: this.isFrozen() ? 'frozen' : 'active_loan_exists' };
    }
    const principal = Math.round(Number(amount));
    if (!Number.isFinite(principal) || principal <= 0) {
      return { ok: false, reason: 'invalid_amount' };
    }

    const dailyInstallment = Math.ceil(principal / QARD_MATURITY_DAYS);
    const loan = {
      id: `qard_${this.state.nextLoanSeq++}`,
      principalBorrowed: principal,
      totalRepayable: principal, // Strictly 0% Riba / 0% markup
      remainingPrincipal: principal,
      totalRepaid: 0,
      maturityDays: QARD_MATURITY_DAYS,
      daysRemaining: QARD_MATURITY_DAYS,
      dailyInstallment,
      missedInstallments: 0,
      isEmergency: Boolean(isEmergency),
      takenOnDay: dayStamp,
      status: BANK_STATUS.ACTIVE,
    };

    simState.funds = round2((simState.funds || 0) + principal);
    this.state.activeLoan = loan;

    return { ok: true, loan: cloneLoan(loan) };
  }

  _settleActiveLoan(loan, finalStatus, extra = {}) {
    loan.status = finalStatus;
    const settled = {
      ...cloneLoan(loan),
      ...extra,
    };
    this.state.loanHistory.push(settled);
    if (finalStatus === BANK_STATUS.REPAID) {
      this.state.activeLoan = null;
    } else {
      this.state.activeLoan = settled;
    }
    return settled;
  }

  payInstallment(simState) {
    if (!simState || !this.hasActiveLoan()) {
      return { ok: false, reason: 'no_active_loan' };
    }
    const loan = this.state.activeLoan;
    const payment = Math.min(loan.dailyInstallment, loan.remainingPrincipal);
    if ((simState.funds || 0) < payment) {
      return { ok: false, reason: 'insufficient_funds', needed: payment };
    }

    simState.funds = round2(simState.funds - payment);
    loan.remainingPrincipal = round2(Math.max(0, loan.remainingPrincipal - payment));
    loan.totalRepaid = round2(loan.totalRepaid + payment);

    if (loan.remainingPrincipal <= 0) {
      this._settleActiveLoan(loan, BANK_STATUS.REPAID);
      return { ok: true, paid: payment, repaidInFull: true, remaining: 0 };
    }

    return {
      ok: true,
      paid: payment,
      repaidInFull: false,
      remaining: loan.remainingPrincipal,
    };
  }

  repayFull(simState) {
    if (!simState || !this.hasActiveLoan()) {
      return { ok: false, reason: 'no_active_loan' };
    }
    const loan = this.state.activeLoan;
    const payment = loan.remainingPrincipal;
    if ((simState.funds || 0) < payment) {
      return { ok: false, reason: 'insufficient_funds', needed: payment };
    }

    simState.funds = round2(simState.funds - payment);
    loan.remainingPrincipal = 0;
    loan.totalRepaid = round2(loan.totalRepaid + payment);
    this._settleActiveLoan(loan, BANK_STATUS.REPAID);

    return { ok: true, paid: payment, repaidInFull: true, remaining: 0 };
  }

  /**
   * Process morning automatic principal installment or Day 10 maturity check.
   * Zero late fees are ever charged for missed installments.
   */
  processMorningTick(simState) {
    if (!simState || !this.hasActiveLoan()) {
      return { event: 'none' };
    }

    const loan = this.state.activeLoan;
    loan.daysRemaining = Math.max(0, loan.daysRemaining - 1);

    if (loan.daysRemaining > 0) {
      const due = Math.min(loan.dailyInstallment, loan.remainingPrincipal);
      if ((simState.funds || 0) >= due) {
        simState.funds = round2(simState.funds - due);
        loan.remainingPrincipal = round2(Math.max(0, loan.remainingPrincipal - due));
        loan.totalRepaid = round2(loan.totalRepaid + due);

        if (loan.remainingPrincipal <= 0) {
          this._settleActiveLoan(loan, BANK_STATUS.REPAID);
          return { event: 'repaid_in_full', paid: due };
        }
        return {
          event: 'installment_paid',
          paid: due,
          remaining: loan.remainingPrincipal,
          daysRemaining: loan.daysRemaining,
        };
      }

      // Missed installment: strictly ZERO penalty money added
      loan.missedInstallments += 1;
      return {
        event: 'installment_missed',
        due,
        remaining: loan.remainingPrincipal,
        daysRemaining: loan.daysRemaining,
      };
    }

    // Day 10 maturity deadline reached (daysRemaining === 0)
    const rem = loan.remainingPrincipal;
    if ((simState.funds || 0) >= rem) {
      simState.funds = round2(simState.funds - rem);
      loan.remainingPrincipal = 0;
      loan.totalRepaid = round2(loan.totalRepaid + rem);
      this._settleActiveLoan(loan, BANK_STATUS.REPAID);
      return { event: 'repaid_at_maturity', paid: rem };
    }

    this.state.frozen = true;
    this.state.defaultReason = 'maturity_expired';
    this._settleActiveLoan(loan, BANK_STATUS.DEFAULTED);
    return {
      event: 'defaulted',
      unpaidBalance: rem,
      shortfall: round2(rem - (simState.funds || 0)),
    };
  }

  /**
   * Check post-tick funds shortfall: triggers Emergency Qard al-Hasan Rescue
   * or Financial Insolvency if an active loan already exists / bank is frozen.
   */
  checkFundsShortfall(simState) {
    if (!simState || (simState.funds ?? 0) >= 0) {
      return { action: 'ok' };
    }

    if (!this.hasActiveLoan() && !this.isFrozen()) {
      return {
        action: 'open_emergency_modal',
        rescueAmount: this.getEmergencyAmount(),
      };
    }

    if (this.hasActiveLoan()) {
      this.state.frozen = true;
      this.state.defaultReason = 'negative_funds_with_active_loan';
      this._settleActiveLoan(this.state.activeLoan, BANK_STATUS.DEFAULTED);
      return {
        action: 'insolvency_default',
        reason: 'negative_funds_with_active_loan',
      };
    }

    return {
      action: 'insolvency_default',
      reason: this.state.defaultReason || 'frozen',
    };
  }

  declineEmergencyRescue() {
    this.state.frozen = true;
    this.state.defaultReason = 'declined_rescue';
    return { defaulted: true, reason: 'declined_rescue' };
  }
}

/**
 * Post-insolvency Waqf sustainability diagnostic for respectful summary modal.
 */
export function buildInsolvencyAdvice(simState, scene) {
  const dailyUpkeep = Math.round(simState?.rates?.dailyUpkeep || 0);
  const dailyWaqfIncome = Math.round(simState?.rates?.dailyWaqfIncome || 0);
  const gap = Math.max(0, dailyUpkeep - dailyWaqfIncome);
  // Net yield of 1 Waqf Shop is ~150/day (185 income - 35 upkeep)
  const recommendedWaqfShops = Math.max(1, Math.ceil(gap / 150));
  const playerFacilityCount = (scene?.structures || []).filter((s) => s.isPlayer).length;

  return {
    dailyUpkeep,
    dailyWaqfIncome,
    gap,
    recommendedWaqfShops,
    playerFacilityCount,
  };
}
