(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-ELECTION-NOT-ACTIVE u101)
(define-constant ERR-VOTER-NOT-REGISTERED u102)
(define-constant ERR-INVALID-CANDIDATE u103)
(define-constant ERR-ALREADY-VOTED u104)
(define-constant ERR-INVALID-VOTE-HASH u105)
(define-constant ERR-INVALID-VOTER-ID u106)
(define-constant ERR-ELECTION-ENDED u107)
(define-constant ERR-INVALID-TIMESTAMP u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-VOTE-WEIGHT u110)
(define-constant ERR-MAX-VOTES-EXCEEDED u111)
(define-constant ERR-GROUP-UPDATE-NOT-ALLOWED u112)
(define-constant ERR-INVALID-UPDATE-PARAM u113)
(define-constant ERR-INVALID-ELECTION-ID u114)
(define-constant ERR-INVALID-VOTE-TYPE u115)
(define-constant ERR-INVALID-PRIVACY-LEVEL u116)
(define-constant ERR-INVALID-GRACE-PERIOD u117)
(define-constant ERR-INVALID-LOCATION u118)
(define-constant ERR-INVALID-CURRENCY u119)
(define-constant ERR-INVALID-STATUS u120)

(define-data-var next-vote-id uint u0)
(define-data-var max-votes uint u10000)
(define-data-var vote-fee uint u10)
(define-data-var authority-contract (optional principal) none)
(define-data-var election-id uint u0)
(define-data-var vote-weight-factor uint u1)
(define-data-var privacy-enabled bool true)

(define-map votes
  { voter-id: principal }
  { candidate: principal, vote-hash: (buff 32), timestamp: uint, vote-weight: uint }
)

(define-map vote-verifications
  { vote-id: uint }
  { verifier: principal, verified: bool, timestamp: uint }
)

(define-map votes-by-election
  { election-id: uint, voter-id: principal }
  { candidate: principal, vote-hash: (buff 32) }
)

(define-read-only (get-vote (voter-id principal))
  (map-get? votes { voter-id: voter-id })
)

(define-read-only (get-vote-verification (vote-id uint))
  (map-get? vote-verifications { vote-id: vote-id })
)

(define-read-only (has-voted (voter-id principal))
  (is-some (map-get? votes { voter-id: voter-id }))
)

(define-read-only (get-vote-count)
  (ok (var-get next-vote-id))
)

(define-private (validate-voter-id (voter-id principal))
  (if (not (is-eq voter-id tx-sender))
      (err ERR-INVALID-VOTER-ID)
      (ok true))
)

(define-private (validate-candidate (candidate principal))
  (contract-call? .ElectionConfig is-valid-candidate candidate)
)

(define-private (validate-vote-hash (vote-hash (buff 32)))
  (if (is-eq (len vote-hash) u32)
      (ok true)
      (err ERR-INVALID-VOTE-HASH))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-vote-weight (weight uint))
  (if (> weight u0)
      (ok true)
      (err ERR-INVALID-VOTE-WEIGHT))
)

(define-private (validate-election-id (id uint))
  (if (is-eq id (var-get election-id))
      (ok true)
      (err ERR-INVALID-ELECTION-ID))
)

(define-private (validate-vote-type (type (string-utf8 50)))
  (if (or (is-eq type u"standard") (is-eq type u"weighted"))
      (ok true)
      (err ERR-INVALID-VOTE-TYPE))
)

(define-private (validate-privacy-level (level uint))
  (if (<= level u3)
      (ok true)
      (err ERR-INVALID-PRIVACY-LEVEL))
)

(define-private (validate-grace-period (period uint))
  (if (<= period u7)
      (ok true)
      (err ERR-INVALID-GRACE-PERIOD))
)

(define-private (validate-location (loc (string-utf8 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-LOCATION))
)

(define-private (validate-currency (cur (string-utf8 20)))
  (if (or (is-eq cur u"STX") (is-eq cur u"USD"))
      (ok true)
      (err ERR-INVALID-CURRENCY))
)

(define-private (validate-status (status bool))
  (if status
      (ok true)
      (err ERR-INVALID-STATUS))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-votes (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-votes new-max)
    (ok true)
  )
)

(define-public (set-vote-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set vote-fee new-fee)
    (ok true)
  )
)

(define-public (set-election-id (new-id uint))
  (begin
    (asserts! (> new-id u0) (err ERR-INVALID-ELECTION-ID))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set election-id new-id)
    (ok true)
  )
)

(define-public (cast-vote (voter-id principal) (candidate principal) (vote-hash (buff 32)) (vote-weight uint))
  (let
    (
      (voter-registered (contract-call? .VoterRegistry is-voter-registered voter-id))
      (election-status (contract-call? .ElectionConfig is-election-active))
      (valid-candidate (unwrap! (validate-candidate candidate) (err ERR-INVALID-CANDIDATE)))
      (has-voted (map-get? votes { voter-id: voter-id }))
      (next-id (var-get next-vote-id))
      (current-max (var-get max-votes))
      (authority (var-get authority-contract))
    )
    (asserts! (< next-id current-max) (err ERR-MAX-VOTES-EXCEEDED))
    (try! (validate-voter-id voter-id))
    (try! (validate-vote-hash vote-hash))
    (try! (validate-vote-weight vote-weight))
    (asserts! election-status (err ERR-ELECTION-NOT-ACTIVE))
    (asserts! voter-registered (err ERR-VOTER-NOT-REGISTERED))
    (asserts! (is-none has-voted) (err ERR-ALREADY-VOTED))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get vote-fee) tx-sender authority-recipient))
    )
    (map-set votes { voter-id: voter-id }
      { candidate: candidate, vote-hash: vote-hash, timestamp: block-height, vote-weight: vote-weight }
    )
    (map-set votes-by-election { election-id: (var-get election-id), voter-id: voter-id }
      { candidate: candidate, vote-hash: vote-hash }
    )
    (contract-call? .VoteStorage record-vote voter-id candidate vote-hash)
    (var-set next-vote-id (+ next-id u1))
    (print { event: "vote-cast", id: next-id, voter: voter-id })
    (ok next-id)
  )
)

(define-public (verify-vote (vote-id uint) (verifier principal))
  (let ((verification (map-get? vote-verifications { vote-id: vote-id })))
    (asserts! (is-eq verifier tx-sender) (err ERR-NOT-AUTHORIZED))
    (map-set vote-verifications { vote-id: vote-id }
      { verifier: verifier, verified: true, timestamp: block-height }
    )
    (print { event: "vote-verified", id: vote-id })
    (ok true)
  )
)

(define-public (update-vote-weight-factor (new-factor uint))
  (begin
    (asserts! (> new-factor u0) (err ERR-INVALID-VOTE-WEIGHT))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set vote-weight-factor new-factor)
    (ok true)
  )
)

(define-public (toggle-privacy (enabled bool))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set privacy-enabled enabled)
    (ok true)
  )
)