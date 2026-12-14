import { useCallback, useEffect, useState } from 'react';

/**
 * 極簡 Hash 路由（#/、#/topic/a_qin、#/review、#/teacher）
 * 使用 hash 可在 GitHub Pages / Netlify 子路徑下正常運作，重新整理亦不會 404。
 */
function parse(hash) {
  const path = hash.replace(/^#/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'topic' && parts[1]) return { name: 'topic', topicId: decodeURIComponent(parts[1]) };
  if (parts[0] === 'review') return { name: 'review' };
  if (parts[0] === 'teacher') return { name: 'teacher' };
  return { name: 'home' };
}

export function useHashRoute() {
  const [route, setRoute] = useState(() => parse(window.location.hash));

  useEffect(() => {
    const onChange = () => {
      setRoute(parse(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((path) => {
    window.location.hash = path;
  }, []);

  return [route, navigate];
}
