/**
 * Bookmark export in HTML, JSON, and CSV formats
 */

export function generateHtmlExport(bookmarks) {
  let html = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n';
  html += '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n';
  html += '<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n';

  function processNode(node, level = 1) {
    const indent = '  '.repeat(level);
    if (node.url) {
      html += `${indent}<DT><A HREF="${node.url}">${node.title}</A>\n`;
    } else {
      html += `${indent}<DT><H3>${node.title}</H3>\n${indent}<DL><p>\n`;
      node.children?.forEach(child => processNode(child, level + 1));
      html += `${indent}</DL><p>\n`;
    }
  }

  processNode(bookmarks);
  html += '</DL><p>';
  return html;
}

export function generateCsvExport(bookmarks) {
  let csv = 'Title,URL,Folder\n';

  function processNode(node, path = '') {
    if (node.url) {
      csv += `"${node.title}","${node.url}","${path}"\n`;
    } else {
      const newPath = path ? `${path}/${node.title}` : node.title;
      node.children?.forEach(child => processNode(child, newPath));
    }
  }

  processNode(bookmarks);
  return csv;
}
