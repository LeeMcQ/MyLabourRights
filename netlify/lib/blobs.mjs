/* Netlify's bundler leaves out packages that are only require()d late inside a
   function, so storage failed in production ("store_unavailable"). This plain
   import puts Netlify Blobs in the bundle; lib/*.js read it from here. */
import * as blobs from '@netlify/blobs';
globalThis.__mlrBlobs = blobs;
