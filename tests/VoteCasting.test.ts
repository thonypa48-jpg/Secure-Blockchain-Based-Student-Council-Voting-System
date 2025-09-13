import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_ELECTION_NOT_ACTIVE = 101;
const ERR_VOTER_NOT_REGISTERED = 102;
const ERR_INVALID_CANDIDATE = 103;
const ERR_ALREADY_VOTED = 104;
const ERR_INVALID_VOTE_HASH = 105;
const ERR_INVALID_VOTER_ID = 106;
const ERR_ELECTION_ENDED = 107;
const ERR_INVALID_TIMESTAMP = 108;
const ERR_AUTHORITY_NOT_VERIFIED = 109;
const ERR_INVALID_VOTE_WEIGHT = 110;
const ERR_MAX_VOTES_EXCEEDED = 111;
const ERR_INVALID_UPDATE_PARAM = 113;
const ERR_INVALID_ELECTION_ID = 114;
const ERR_INVALID_VOTE_TYPE = 115;
const ERR_INVALID_PRIVACY_LEVEL = 116;
const ERR_INVALID_GRACE_PERIOD = 117;
const ERR_INVALID_LOCATION = 118;
const ERR_INVALID_CURRENCY = 119;
const ERR_INVALID_STATUS = 120;

interface Vote {
  candidate: string;
  voteHash: Uint8Array;
  timestamp: number;
  voteWeight: number;
}

interface VoteVerification {
  verifier: string;
  verified: boolean;
  timestamp: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class VoteCastingMock {
  state: {
    nextVoteId: number;
    maxVotes: number;
    voteFee: number;
    authorityContract: string | null;
    electionId: number;
    voteWeightFactor: number;
    privacyEnabled: boolean;
    votes: Map<string, Vote>;
    voteVerifications: Map<number, VoteVerification>;
    votesByElection: Map<string, { candidate: string; voteHash: Uint8Array }>;
  } = {
    nextVoteId: 0,
    maxVotes: 10000,
    voteFee: 10,
    authorityContract: null,
    electionId: 0,
    voteWeightFactor: 1,
    privacyEnabled: true,
    votes: new Map(),
    voteVerifications: new Map(),
    votesByElection: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];
  mockRegistry: Map<string, boolean> = new Map();
  mockConfig: { active: boolean; candidates: Set<string> } = { active: true, candidates: new Set() };

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextVoteId: 0,
      maxVotes: 10000,
      voteFee: 10,
      authorityContract: null,
      electionId: 0,
      voteWeightFactor: 1,
      privacyEnabled: true,
      votes: new Map(),
      voteVerifications: new Map(),
      votesByElection: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
    this.mockRegistry = new Map();
    this.mockConfig = { active: true, candidates: new Set() };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMaxVotes(newMax: number): Result<boolean> {
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.maxVotes = newMax;
    return { ok: true, value: true };
  }

  setVoteFee(newFee: number): Result<boolean> {
    if (newFee < 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.voteFee = newFee;
    return { ok: true, value: true };
  }

  setElectionId(newId: number): Result<boolean> {
    if (newId <= 0) return { ok: false, value: ERR_INVALID_ELECTION_ID };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.electionId = newId;
    return { ok: true, value: true };
  }

  castVote(
    voterId: string,
    candidate: string,
    voteHash: Uint8Array,
    voteWeight: number
  ): Result<number> {
    if (this.state.nextVoteId >= this.state.maxVotes) return { ok: false, value: ERR_MAX_VOTES_EXCEEDED };
    if (voterId !== this.caller) return { ok: false, value: ERR_INVALID_VOTER_ID };
    if (voteHash.length !== 32) return { ok: false, value: ERR_INVALID_VOTE_HASH };
    if (voteWeight <= 0) return { ok: false, value: ERR_INVALID_VOTE_WEIGHT };
    if (!this.mockConfig.active) return { ok: false, value: ERR_ELECTION_NOT_ACTIVE };
    if (!this.mockRegistry.get(voterId)) return { ok: false, value: ERR_VOTER_NOT_REGISTERED };
    if (!this.mockConfig.candidates.has(candidate)) return { ok: false, value: ERR_INVALID_CANDIDATE };
    if (this.state.votes.has(voterId)) return { ok: false, value: ERR_ALREADY_VOTED };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.voteFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextVoteId;
    this.state.votes.set(voterId, {
      candidate,
      voteHash,
      timestamp: this.blockHeight,
      voteWeight,
    });
    this.state.votesByElection.set(`${this.state.electionId}-${voterId}`, { candidate, voteHash });
    this.state.nextVoteId++;
    return { ok: true, value: id };
  }

  verifyVote(voteId: number, verifier: string): Result<boolean> {
    if (verifier !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.voteVerifications.set(voteId, {
      verifier,
      verified: true,
      timestamp: this.blockHeight,
    });
    return { ok: true, value: true };
  }

  updateVoteWeightFactor(newFactor: number): Result<boolean> {
    if (newFactor <= 0) return { ok: false, value: ERR_INVALID_VOTE_WEIGHT };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.voteWeightFactor = newFactor;
    return { ok: true, value: true };
  }

  togglePrivacy(enabled: boolean): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.privacyEnabled = enabled;
    return { ok: true, value: true };
  }

  getVote(voterId: string): Vote | null {
    return this.state.votes.get(voterId) || null;
  }

  getVoteVerification(voteId: number): VoteVerification | null {
    return this.state.voteVerifications.get(voteId) || null;
  }

  hasVoted(voterId: string): boolean {
    return this.state.votes.has(voterId);
  }

  getVoteCount(): Result<number> {
    return { ok: true, value: this.state.nextVoteId };
  }
}

describe("VoteCasting", () => {
  let contract: VoteCastingMock;

  beforeEach(() => {
    contract = new VoteCastingMock();
    contract.reset();
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("sets max votes successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setMaxVotes(20000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.maxVotes).toBe(20000);
  });

  it("sets vote fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setVoteFee(20);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.voteFee).toBe(20);
  });

  it("sets election id successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setElectionId(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.electionId).toBe(1);
  });

  it("casts vote successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setElectionId(1);
    contract.mockRegistry.set("ST1TEST", true);
    contract.mockConfig.candidates.add("CAND1");
    const voteHash = new Uint8Array(32).fill(0);
    const result = contract.castVote("ST1TEST", "CAND1", voteHash, 1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const vote = contract.getVote("ST1TEST");
    expect(vote?.candidate).toBe("CAND1");
    expect(vote?.voteWeight).toBe(1);
    expect(contract.stxTransfers).toEqual([{ amount: 10, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects vote without authority", () => {
    contract.mockRegistry.set("ST1TEST", true);
    contract.mockConfig.candidates.add("CAND1");
    const voteHash = new Uint8Array(32).fill(0);
    const result = contract.castVote("ST1TEST", "CAND1", voteHash, 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects duplicate vote", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setElectionId(1);
    contract.mockRegistry.set("ST1TEST", true);
    contract.mockConfig.candidates.add("CAND1");
    const voteHash = new Uint8Array(32).fill(0);
    contract.castVote("ST1TEST", "CAND1", voteHash, 1);
    const result = contract.castVote("ST1TEST", "CAND1", voteHash, 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ALREADY_VOTED);
  });

  it("rejects invalid voter id", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setElectionId(1);
    contract.mockRegistry.set("ST1TEST", true);
    contract.mockConfig.candidates.add("CAND1");
    const voteHash = new Uint8Array(32).fill(0);
    const result = contract.castVote("ST3FAKE", "CAND1", voteHash, 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_VOTER_ID);
  });

  it("rejects invalid vote hash", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setElectionId(1);
    contract.mockRegistry.set("ST1TEST", true);
    contract.mockConfig.candidates.add("CAND1");
    const voteHash = new Uint8Array(31).fill(0);
    const result = contract.castVote("ST1TEST", "CAND1", voteHash, 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_VOTE_HASH);
  });

  it("rejects invalid candidate", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.setElectionId(1);
    contract.mockRegistry.set("ST1TEST", true);
    const voteHash = new Uint8Array(32).fill(0);
    const result = contract.castVote("ST1TEST", "CAND2", voteHash, 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CANDIDATE);
  });

  it("verifies vote successfully", () => {
    const result = contract.verifyVote(0, "ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const verification = contract.getVoteVerification(0);
    expect(verification?.verified).toBe(true);
    expect(verification?.verifier).toBe("ST1TEST");
  });

  it("rejects verification by unauthorized", () => {
    const result = contract.verifyVote(0, "ST3FAKE");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("updates vote weight factor successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.updateVoteWeightFactor(2);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.voteWeightFactor).toBe(2);
  });

  it("toggles privacy successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.togglePrivacy(false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.privacyEnabled).toBe(false);
  });

  it("gets vote count correctly", () => {
    const result = contract.getVoteCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
  });

  it("checks has voted correctly", () => {
    expect(contract.hasVoted("ST1TEST")).toBe(false);
  });

  it("parses Clarity types", () => {
    const name = stringUtf8CV("Test");
    const num = uintCV(10);
    expect(name.value).toBe("Test");
    expect(num.value).toEqual(BigInt(10));
  });
});