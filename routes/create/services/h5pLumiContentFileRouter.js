import express from 'express';
import H5PServer from '@lumieducation/h5p-server';
import { errorHandler } from '@lumieducation/h5p-express/build/expressErrorHandler.js';
import { ownedMediaByteRange } from '../utils/ownedMediaResponse.js';
import { isSavedIFrameTextSource, readSavedIFrameTextResponse, sendVerifiedIFrameTextResponse } from './iframeTextPreviewResponse.js';

class UnsatisfiableLumiRange extends Error {
  constructor(length) {
    super('The requested byte range is unavailable.');
    this.length = length;
  }
}

const requestedRange = req => length => {
  if (!Number.isSafeInteger(length) || length < 0) throw new TypeError('Invalid content file size.');
  // This mutable SDK stream has no strong byte validator. An If-Range request
  // therefore receives the complete representation, including date validators.
  if (req.method !== 'GET' || req.headers['if-range'] !== undefined) return undefined;
  const range = ownedMediaByteRange(req.headers.range, Math.max(length, 1));
  if (range && (range.unsatisfiable || length === 0)) throw new UnsatisfiableLumiRange(length);
  return range || undefined;
};

function sendFileStream(req, res, next, { stream, stats, mimetype, range }) {
  if (!stream?.pipe || !stream.destroy || !Number.isSafeInteger(stats?.size) || stats.size < 0
    || typeof mimetype !== 'string') throw new TypeError('Invalid SDK content stream.');
  let settled = false;
  const cleanup = () => {
    req.removeListener('aborted', stop);
    res.removeListener('close', stop);
  };
  const stop = () => {
    settled = true;
    cleanup();
    stream.destroy();
  };
  const error = failure => {
    if (settled) return;
    settled = true;
    cleanup();
    stream.unpipe(res);
    stream.destroy();
    if (res.headersSent) res.destroy(failure);
    else {
      res.removeHeader('Content-Length');
      res.removeHeader('Content-Range');
      next(failure);
    }
  };
  stream.on('error', error);
  stream.once('end', () => { settled = true; cleanup(); });
  stream.once('close', () => {
    if (!settled && !stream.readableEnded) error(new Error('The content stream closed before completion.'));
  });
  req.once('aborted', stop);
  res.once('close', stop);
  if (req.aborted || res.destroyed) { stop(); return; }

  res.type(mimetype);
  res.set('Cache-Control', 'private, no-store');
  res.set('Accept-Ranges', 'bytes');
  res.set('Content-Length', String(range ? range.end - range.start + 1 : stats.size));
  if (range) res.set('Content-Range', `bytes ${range.start}-${range.end}/${stats.size}`);
  res.status(range ? 206 : 200);
  if (req.method === 'HEAD') {
    stop();
    res.end();
  } else stream.pipe(res);
}

/**
 * Mount after CREATE authentication and attachLumiUser. The official endpoint
 * retains permanent/temporary file permissions, path validation and streaming
 * capacity. Disable only its two file routes in the companion SDK router.
 */
export function createLumiContentFileRouter(editor, { handleErrors = true, languageOverride = 'auto' } = {}) {
  const router = express.Router();
  const endpoint = new H5PServer.H5PAjaxEndpoint(editor);
  const serve = temporary => async (req, res, next) => {
    let file;
    try {
      file = temporary
        ? await endpoint.getTemporaryFile(req.params.file, req.user, requestedRange(req))
        : await endpoint.getContentFile(req.params.id, req.params.file, req.user, requestedRange(req));
      if (!temporary && isSavedIFrameTextSource(req.params.file)) {
        // The endpoint's authorized stream can fail while we verify the full
        // saved reading. Retain that failure before choosing either response.
        let streamFailure;
        const failed = error => { streamFailure = error; };
        file.stream.once('error', failed);
        try {
          const reading = await readSavedIFrameTextResponse(editor, {
            contentId: req.params.id, filename: req.params.file, user: req.user
          });
          if (streamFailure) throw streamFailure;
          if (reading) {
            file.stream.destroy();
            return sendVerifiedIFrameTextResponse(req, res, reading);
          }
        } finally { file.stream.removeListener('error', failed); }
      }
      sendFileStream(req, res, next, file);
    } catch (error) {
      file?.stream?.destroy();
      if (req.aborted || res.destroyed) return;
      if (error instanceof UnsatisfiableLumiRange) {
        res.set('Cache-Control', 'private, no-store');
        res.set('Accept-Ranges', 'bytes');
        res.set('Content-Range', `bytes */${error.length}`);
        res.set('Content-Length', '0');
        res.status(416).end();
      } else next(error);
    }
  };
  router.get(`${editor.config.contentFilesUrl}/:id/:file(*)`, serve(false));
  router.get(`${editor.config.temporaryFilesUrl}/:file(*)`, serve(true));
  if (handleErrors) router.use(errorHandler(languageOverride));
  return router;
}
