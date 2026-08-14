// csv.js - turns report rows into CSV text (no library needed)

// cell: quotes anything containing a comma, quote, or newline
function cell(value) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (text.indexOf(",") === -1 && text.indexOf('"') === -1 && text.indexOf("\n") === -1) {
    return text;
  }
  return '"' + text.replace(/"/g, '""') + '"';
}

// toCsv: columns is a list of [key, heading] pairs
function toCsv(columns, rows) {
  const lines = [columns.map(function (c) { return cell(c[1]); }).join(",")];

  rows.forEach(function (row) {
    lines.push(columns.map(function (c) { return cell(row[c[0]]); }).join(","));
  });

  return lines.join("\n");
}

module.exports = { toCsv: toCsv, cell: cell };
