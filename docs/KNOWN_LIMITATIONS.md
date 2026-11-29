# Known Limitations

1. **No map**: By design, there is no map component, GeoJSON, or settlement boundary data (and `g2p_register_refugees` has no populated settlement/district columns).
2. **No login**: Intended for `127.0.0.1`-only local demonstration.
3. **Demo data only**: Figures reflect seeded fictional demo records.
4. **PBMS vs Bridge scope**: `g2pbridgedb` contains smoke-test envelopes (`UG_REF_CBI`, 600,000) that do not belong to `pbmsdb.g2p_program_definition`. `Funds Blocked (UGX)` is filtered to PBMS programmes only so smoke-test records do not inflate PBMS totals.
5. **Failed/empty programmes**: `Emergency Cash Assistance` and `Disability Program` currently have no completed `bgtaskdb` disbursement envelopes and appear as `0` / empty-state notices rather than being hidden.
