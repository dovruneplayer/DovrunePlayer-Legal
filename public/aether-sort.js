(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.AetherSort = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // A-Z must be deterministic on every Android WebView and browser.
  // Do not use Intl.Collator here: ICU/device locale changes can make the same
  // library order differently across phones. Direct lexical comparison keeps
  // the visible-title order stable; e.g. "500 Miles" always precedes "7 Years".
  const YEAR_FIELDS = [
    'year', 'releaseYear', 'yearReleased', 'release_year', 'albumYear',
    'releaseDate', 'originalReleaseDate', 'dateReleased', 'date',
    'originalReleaseYear', 'yearText'
  ];
  const DURATION_FIELDS = [
    'durationSeconds', 'durationInSeconds', 'lengthSeconds', 'lengthInSeconds',
    'durationMs', 'durationMillis', 'duration_ms', 'lengthMs', 'lengthMillis',
    'length_ms', 'duration', 'trackDuration', 'durationText',
    'durationFormatted', 'length', 'time'
  ];

  function cleanText(value) {
    return String(value == null ? '' : value).normalize('NFKC').trim().replace(/\s+/g, ' ');
  }

  function lexicalKey(value) {
    // Ignore accents/case for predictable alphabetical sorting, but preserve
    // punctuation and leading digits. NFKD also normalizes full-width forms.
    return cleanText(value)
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function textCompare(a, b, descending) {
    const left = lexicalKey(a);
    const right = lexicalKey(b);
    // Missing labels stay at the bottom in either direction.
    if (!left && !right) return 0;
    if (!left) return 1;
    if (!right) return -1;
    // JavaScript string relational operators compare code units, not natural
    // numbers, so leading 5 sorts before leading 7 independent of device locale.
    const result = left < right ? -1 : left > right ? 1 : 0;
    return descending ? -result : result;
  }

  function numericCompare(a, b, descending) {
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    const result = a < b ? -1 : a > b ? 1 : 0;
    return descending ? -result : result;
  }

  function yearFromValue(raw) {
    if (raw == null || String(raw).trim() === '') return null;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const value = Math.trunc(raw);
      return value >= 1000 && value <= 2999 ? value : null;
    }
    const value = String(raw).trim();
    if (/^\d{4}$/.test(value)) {
      const number = Number(value);
      return number >= 1000 && number <= 2999 ? number : null;
    }
    const match = value.match(/(?:^|[^0-9])((?:18|19|20|21)\d{2})(?:[^0-9]|$)/);
    return match ? Number(match[1]) : null;
  }

  function year(song) {
    if (!song || typeof song !== 'object') return null;
    for (const field of YEAR_FIELDS) {
      const found = yearFromValue(song[field]);
      if (found != null) return found;
    }
    // Some tracks only have a year in their visible tag/title,
    // e.g. "A Thousand Years (2011)". Use that as a last-resort year source.
    for (const field of ['title', 'name', 'album', 'fileName']) {
      const value = cleanText(song[field]);
      if (!value) continue;
      const match = value.match(/[([{]((?:18|19|20|21)\d{2})[)\]}](?!.*[([{](?:18|19|20|21)\d{2}[)\]}])/)
        || value.match(/(?:^|[\s._-])((?:18|19|20|21)\d{2})\s*$/);
      if (match) return Number(match[1]);
    }
    return null;
  }

  function parseDurationText(value) {
    const text = cleanText(value);
    if (!text) return null;
    // ISO-8601 audio duration, such as PT3M42S or PT1H2M3S.
    const iso = text.match(/^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
    if (iso) {
      const total = Number(iso[1] || 0) * 3600 + Number(iso[2] || 0) * 60 + Number(iso[3] || 0);
      return Number.isFinite(total) && total > 0 ? total : null;
    }
    // Clock strings: m:ss or h:mm:ss. Seconds must be in the normal 0-59 range.
    if (text.includes(':')) {
      const parts = text.split(':');
      if (parts.length >= 2 && parts.length <= 3 && parts.every(part => /^\d+(?:\.\d+)?$/.test(part))) {
        const nums = parts.map(Number);
        if (nums[nums.length - 1] >= 60) return null;
        if (parts.length === 3 && nums[1] >= 60) return null;
        const total = nums.reduce((sum, part) => sum * 60 + part, 0);
        return Number.isFinite(total) && total > 0 ? total : null;
      }
    }
    // Human-readable values such as "3m 42s", "1h 2m", or "225 sec".
    const units = text.match(/^(?:(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes))?\s*(?:(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds))?$/i);
    if (units && (units[1] || units[2] || units[3])) {
      const total = Number(units[1] || 0) * 3600 + Number(units[2] || 0) * 60 + Number(units[3] || 0);
      return Number.isFinite(total) && total > 0 ? total : null;
    }
    const number = Number(text);
    if (Number.isFinite(number) && number > 0) return number;
    return null;
  }

  function durationSeconds(song) {
    if (!song || typeof song !== 'object') return null;
    for (const field of DURATION_FIELDS) {
      const raw = song[field];
      if (raw == null || String(raw).trim() === '') continue;
      const parsed = parseDurationText(raw);
      if (parsed == null || parsed <= 0) continue;
      if (['durationMs', 'durationMillis', 'duration_ms', 'lengthMs', 'lengthMillis', 'length_ms'].includes(field)) return parsed / 1000;
      if (['durationSeconds', 'durationInSeconds', 'lengthSeconds', 'lengthInSeconds'].includes(field)) return parsed;
      // The legacy `duration` property is seconds in the player. Some older
      // imported records stored milliseconds in that same field, so detect
      // only values far beyond any normal music-track length.
      if ((field === 'duration' || field === 'length') && parsed >= 10000) return parsed / 1000;
      return parsed;
    }
    return null;
  }

  function rating(song) {
    if (!song || typeof song !== 'object') return null;
    for (const field of ['rating', 'userRating', 'stars', 'ratingValue', 'user_rating']) {
      const raw = song[field];
      if (raw == null || String(raw).trim() === '') continue;
      const value = Number(raw);
      if (Number.isFinite(value) && value > 0) return value;
    }
    return null;
  }

  function title(song) {
    return cleanText(song && (song.title || song.name || song.fileName));
  }
  function artist(song) {
    return cleanText(song && (song.artist || song.albumArtist || song.album_artist));
  }
  function album(song) {
    return cleanText(song && song.album);
  }
  function id(song) {
    return cleanText(song && (song.id));
  }

  function tieBreak(a, b, descending) {
    return textCompare(title(a), title(b), descending)
      || textCompare(artist(a), artist(b), descending)
      || textCompare(album(a), album(b), descending)
      || textCompare(id(a), id(b), descending);
  }

  function normalizeMode(mode) {
    const value = cleanText(mode || 'default').toLowerCase()
      .replace(/[–—]/g, '-')
      .replace(/:/g, '')
      .replace(/\s+/g, '-');
    if (['default', 'default-order', 'original', 'source', ''].includes(value)) return 'default';
    if (['a-z', 'az', 'name-asc', 'title-asc', 'alphabetical', 'ascending'].includes(value)) return 'name-asc';
    if (['z-a', 'za', 'name-desc', 'title-desc', 'descending'].includes(value)) return 'name-desc';
    if (['artist', 'artist-asc'].includes(value)) return 'artist';
    if (['album', 'album-asc'].includes(value)) return 'album';
    if (['plays', 'most-played', 'plays-desc'].includes(value)) return 'plays';
    if (['year-asc', 'year-old-to-new', 'old-to-new'].includes(value)) return 'year-asc';
    if (['year-desc', 'year-new-to-old', 'new-to-old'].includes(value)) return 'year-desc';
    if (['length-asc', 'duration-asc', 'shortest-to-longest', 'length-shortest-to-longest'].includes(value)) return 'length-asc';
    if (['length-desc', 'duration-desc', 'longest-to-shortest', 'length-longest-to-shortest'].includes(value)) return 'length-desc';
    if (['rating', 'rating-desc', 'highest-rated', 'highest-to-lowest'].includes(value)) return 'rating';
    if (['custom', 'custom-order', 'manual'].includes(value)) return 'custom';
    return 'default';
  }

  function compareSongs(a, b, mode, rankMap) {
    const normalized = normalizeMode(mode);
    if (normalized === 'default') return 0;
    if (normalized === 'custom') {
      if (!(rankMap instanceof Map) && !(rankMap && typeof rankMap === 'object')) return 0;
      const rank = item => {
        const key = id(item);
        if (rankMap instanceof Map) return rankMap.has(key) ? Number(rankMap.get(key)) : null;
        return Object.prototype.hasOwnProperty.call(rankMap, key) ? Number(rankMap[key]) : null;
      };
      const result = numericCompare(rank(a), rank(b), false);
      return result || 0;
    }
    if (normalized === 'name-asc') return tieBreak(a, b, false);
    if (normalized === 'name-desc') return tieBreak(a, b, true);
    if (normalized === 'artist' || normalized === 'album') {
      const fieldValue = normalized === 'artist' ? artist : album;
      return textCompare(fieldValue(a), fieldValue(b), false) || tieBreak(a, b, false);
    }
    if (normalized === 'plays') {
      const plays = item => {
        const raw = item && (item.playCount != null ? item.playCount : item.plays);
        if (raw == null || String(raw).trim() === '') return null;
        const value = Number(raw);
        return Number.isFinite(value) && value >= 0 ? value : null;
      };
      return numericCompare(plays(a), plays(b), true) || tieBreak(a, b, false);
    }
    if (normalized === 'year-asc') return numericCompare(year(a), year(b), false) || tieBreak(a, b, false);
    if (normalized === 'year-desc') return numericCompare(year(a), year(b), true) || tieBreak(a, b, false);
    if (normalized === 'length-asc') return numericCompare(durationSeconds(a), durationSeconds(b), false) || tieBreak(a, b, false);
    if (normalized === 'length-desc') return numericCompare(durationSeconds(a), durationSeconds(b), true) || tieBreak(a, b, false);
    if (normalized === 'rating') return numericCompare(rating(a), rating(b), true) || tieBreak(a, b, false);
    return 0;
  }

  function sortSongs(list, mode, rankMap) {
    const input = Array.isArray(list) ? list : [];
    const normalized = normalizeMode(mode);
    // Default means preserve the source order (recently played, most played,
    // album order, playlist order, or import order), not silently force A-Z.
    if (normalized === 'default' || (normalized === 'custom' && !rankMap)) return input.slice();
    return input.map((song, index) => ({ song, index }))
      .sort((a, b) => compareSongs(a.song, b.song, normalized, rankMap) || a.index - b.index)
      .map(entry => entry.song);
  }

  function sortNames(list, mode) {
    const input = Array.isArray(list) ? list : [];
    const normalized = normalizeMode(mode);
    if (normalized === 'default' || normalized === 'custom') return input.slice();
    const descending = normalized === 'name-desc';
    return input.map((value, index) => ({ value, index }))
      .sort((a, b) => textCompare(a.value, b.value, descending) || a.index - b.index)
      .map(entry => entry.value);
  }

  // Shared comparator for Playlist collections (playlists and folders).
  // countSongs must return the number of visible tracks contained by an item.
  function comparePlaylistItems(a, b, mode, countSongs) {
    const normalized = cleanText(mode || 'default').toLowerCase();
    const nameA = cleanText(a && a.name);
    const nameB = cleanText(b && b.name);
    if (normalized === 'default') return 0;
    if (normalized === 'name-asc' || normalized === 'a-z') {
      return textCompare(nameA, nameB, false);
    }
    if (normalized === 'name-desc' || normalized === 'z-a') {
      return textCompare(nameA, nameB, true);
    }
    if (normalized === 'songs-asc' || normalized === 'songs-desc') {
      const getCount = item => {
        if (typeof countSongs !== 'function') return 0;
        const value = Number(countSongs(item));
        return Number.isFinite(value) && value >= 0 ? value : null;
      };
      return numericCompare(getCount(a), getCount(b), normalized === 'songs-desc')
        || textCompare(nameA, nameB, false);
    }
    if (normalized === 'custom') {
      const getOrder = item => {
        const raw = item && item.order;
        if (raw == null || String(raw).trim() === '') return null;
        const value = Number(raw);
        return Number.isFinite(value) ? value : null;
      };
      return numericCompare(getOrder(a), getOrder(b), false);
    }
    return 0;
  }

  return { year, durationSeconds, rating, normalizeMode, compareText: textCompare, compareSongs, sortSongs, sortNames, comparePlaylistItems };
});
