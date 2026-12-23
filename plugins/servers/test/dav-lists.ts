// How WebDAV servers write what is in a folder. In each list are a folder and two files, one of them empty.

/** As rclone 1.76 (`rclone serve webdav`) wrote it for the plugin's question. Only the breaks between lines are added. */
const rclone = `<?xml version="1.0" encoding="UTF-8"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>/</D:href><D:propstat><D:prop>
<D:resourcetype><D:collection xmlns:D="DAV:"/></D:resourcetype><D:getlastmodified>Wed, 23 Dec 2026 06:32:45 GMT</D:getlastmodified>
</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat><D:propstat><D:prop><D:getcontentlength></D:getcontentlength></D:prop>
<D:status>HTTP/1.1 404 Not Found</D:status></D:propstat></D:response><D:response><D:href>/100%25%20%231%20&amp;%20%C3%BC.txt</D:href>
<D:propstat><D:prop><D:resourcetype></D:resourcetype><D:getcontentlength>3</D:getcontentlength>
<D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
</D:response><D:response><D:href>/docs/</D:href><D:propstat><D:prop><D:resourcetype><D:collection xmlns:D="DAV:"/></D:resourcetype>
<D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
<D:propstat><D:prop><D:getcontentlength></D:getcontentlength></D:prop><D:status>HTTP/1.1 404 Not Found</D:status></D:propstat>
</D:response><D:response><D:href>/empty</D:href><D:propstat><D:prop><D:resourcetype></D:resourcetype>
<D:getcontentlength>0</D:getcontentlength><D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified></D:prop>
<D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response></D:multistatus>`;

/** As dufs 0.47 wrote it, but without the folder itself. */
const dufs = `<?xml version="1.0" encoding="utf-8" ?>
<D:multistatus xmlns:D="DAV:">
<D:response>
<D:href>/100%25%20%231%20%26%20%C3%BC.txt</D:href>
<D:propstat>
<D:prop>
<D:displayname>100% #1 &amp; ü.txt</D:displayname>
<D:getcontentlength>3</D:getcontentlength>
<D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified>
<D:resourcetype></D:resourcetype>
</D:prop>
<D:status>HTTP/1.1 200 OK</D:status>
</D:propstat>
</D:response><D:response>
<D:href>/docs/</D:href>
<D:propstat>
<D:prop>
<D:displayname>docs</D:displayname>
<D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified>
<D:resourcetype><D:collection/></D:resourcetype>
</D:prop>
<D:status>HTTP/1.1 200 OK</D:status>
</D:propstat>
</D:response><D:response>
<D:href>/empty</D:href>
<D:propstat>
<D:prop>
<D:displayname>empty</D:displayname>
<D:getcontentlength>0</D:getcontentlength>
<D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified>
<D:resourcetype></D:resourcetype>
</D:prop>
<D:status>HTTP/1.1 200 OK</D:status>
</D:propstat>
</D:response>
</D:multistatus>`;

// The others aren't recorded. They are written after what is known of these servers.

/** Nextcloud writes the codes of letters small, and says 404 of what a folder hasn't got. */
const nextcloud = `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:s="http://sabredav.org/ns" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns">
<d:response><d:href>/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype>
<d:getlastmodified>Wed, 23 Dec 2026 06:32:45 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
<d:propstat><d:prop><d:getcontentlength/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat></d:response>
<d:response><d:href>/docs/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype>
<d:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
<d:propstat><d:prop><d:getcontentlength/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat></d:response>
<d:response><d:href>/100%25%20%231%20%26%20%c3%bc.txt</d:href><d:propstat><d:prop><d:resourcetype/>
<d:getcontentlength>3</d:getcontentlength><d:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</d:getlastmodified></d:prop>
<d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response><d:response><d:href>/empty</d:href><d:propstat><d:prop>
<d:resourcetype/><d:getcontentlength>0</d:getcontentlength><d:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</d:getlastmodified>
</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`;

/** Apache has several prefixes for one namespace, each in the element that needs it. */
const apache = `<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:" xmlns:ns0="DAV:">
<D:response xmlns:lp1="DAV:" xmlns:lp2="http://apache.org/dav/props/">
<D:href>/</D:href><D:propstat><D:prop><lp1:resourcetype><D:collection/></lp1:resourcetype>
<lp1:getlastmodified>Wed, 23 Dec 2026 06:32:45 GMT</lp1:getlastmodified></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
<D:propstat><D:prop><ns0:getcontentlength/></D:prop><D:status>HTTP/1.1 404 Not Found</D:status></D:propstat></D:response>
<D:response xmlns:lp1="DAV:" xmlns:lp2="http://apache.org/dav/props/">
<D:href>/100%25%20%231%20&amp;%20%c3%bc.txt</D:href><D:propstat><D:prop><lp1:resourcetype/>
<lp1:getcontentlength>3</lp1:getcontentlength><lp1:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</lp1:getlastmodified>
</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
<D:response xmlns:lp1="DAV:" xmlns:lp2="http://apache.org/dav/props/">
<D:href>/empty</D:href><D:propstat><D:prop><lp1:resourcetype/>
<lp1:getcontentlength>0</lp1:getcontentlength><lp1:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</lp1:getlastmodified>
</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
<D:response xmlns:lp1="DAV:" xmlns:lp2="http://apache.org/dav/props/">
<D:href>/docs/</D:href><D:propstat><D:prop><lp1:resourcetype><D:collection/></lp1:resourcetype>
<lp1:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</lp1:getlastmodified></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
<D:propstat><D:prop><ns0:getcontentlength/></D:prop><D:status>HTTP/1.1 404 Not Found</D:status></D:propstat></D:response>
</D:multistatus>`;

/** nginx has no `/` at the end of a folder, which only its type gives away. */
const nginx = `<?xml version="1.0" encoding="utf-8" ?>
<D:multistatus xmlns:D="DAV:">
<D:response><D:href>/</D:href><D:propstat><D:prop><D:getlastmodified>Wed, 23 Dec 2026 06:32:45 GMT</D:getlastmodified>
<D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
<D:response><D:href>/docs</D:href><D:propstat><D:prop><D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified>
<D:resourcetype><D:collection/></D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
<D:response><D:href>/100%25%20%231%20&amp;%20%C3%BC.txt</D:href><D:propstat><D:prop><D:getcontentlength>3</D:getcontentlength>
<D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified><D:resourcetype></D:resourcetype></D:prop>
<D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
<D:response><D:href>/empty</D:href><D:propstat><D:prop><D:getcontentlength>0</D:getcontentlength>
<D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified><D:resourcetype></D:resourcetype></D:prop>
<D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>
</D:multistatus>`;

/** IIS writes whole addresses, the status before what it is for, and a size of 0 for folders. */
const iis = `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>https://nas.example.com/</D:href>
<D:propstat><D:status>HTTP/1.1 200 OK</D:status><D:prop><D:getcontentlength>0</D:getcontentlength>
<D:getlastmodified>Wed, 23 Dec 2026 06:32:45 GMT</D:getlastmodified><D:resourcetype><D:collection/></D:resourcetype></D:prop>
</D:propstat></D:response><D:response><D:href>https://nas.example.com/100%25%20%231%20%26%20%C3%BC.txt</D:href><D:propstat>
<D:status>HTTP/1.1 200 OK</D:status><D:prop><D:getcontentlength>3</D:getcontentlength>
<D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified><D:resourcetype/></D:prop></D:propstat></D:response><D:response>
<D:href>https://nas.example.com/docs/</D:href><D:propstat><D:status>HTTP/1.1 200 OK</D:status><D:prop>
<D:getcontentlength>0</D:getcontentlength><D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified>
<D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response><D:response>
<D:href>https://nas.example.com/empty</D:href><D:propstat><D:status>HTTP/1.1 200 OK</D:status><D:prop>
<D:getcontentlength>0</D:getcontentlength><D:getlastmodified>Tue, 03 Feb 2026 10:20:30 GMT</D:getlastmodified><D:resourcetype/>
</D:prop></D:propstat></D:response></D:multistatus>`;

export const LISTS = { rclone, dufs, nextcloud, apache, nginx, iis };
