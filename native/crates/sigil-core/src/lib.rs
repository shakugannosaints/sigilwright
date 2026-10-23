//! Platform-independent Sigilwright document and computation contracts.
pub mod analysis;
pub mod cost;
pub mod document;
pub mod exchange;
pub mod fresh_chain;
pub mod geometry;
pub mod graph;
pub mod number;

pub const SOURCE_COMMIT: &str = "d1667bb6";
pub const SAVE_SCHEMA: u64 = 18;
pub const ECONOMY_VERSION: u64 = 17;
pub const ALGORITHM_VERSION: &str = "native-geometry-v1";
