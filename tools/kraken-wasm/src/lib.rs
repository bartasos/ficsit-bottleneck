//! Oodle Kraken decompression for the browser: oozextract behind three plain exports, so the
//! app loads it with the standard WebAssembly API (src/core/import/game-files/kraken.ts).

use std::alloc::{alloc as raw_alloc, dealloc as raw_dealloc, Layout};
use std::slice;

/// A buffer of `len` bytes in this module's memory, for the caller to fill or read.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    match Layout::array::<u8>(len.max(1)) {
        Ok(layout) => unsafe { raw_alloc(layout) },
        Err(_) => std::ptr::null_mut(),
    }
}

/// Frees a buffer `alloc` gave, with the same `len`.
#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if let Ok(layout) = Layout::array::<u8>(len.max(1)) {
        raw_dealloc(ptr, layout);
    }
}

/// Decompresses `src` into `dst`, which must be exactly the raw length. Returns the bytes
/// written, or -1 when the input is not valid.
#[no_mangle]
pub unsafe extern "C" fn decompress(src: *const u8, src_len: usize, dst: *mut u8, dst_len: usize) -> isize {
    if src.is_null() || dst.is_null() {
        return -1;
    }
    let input = slice::from_raw_parts(src, src_len);
    let output = slice::from_raw_parts_mut(dst, dst_len);
    match oozextract::Extractor::new().read_from_slice(input, output) {
        Ok(n) => n as isize,
        Err(_) => -1,
    }
}
