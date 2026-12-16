import Notify from 'simple-notify';
import 'simple-notify/dist/simple-notify.css';

function download_table_as_csv(table_id, separator = ',') {
  const rows = document.querySelectorAll('table#' + table_id + ' tr');
  const csv = [];
  for (let i = 0; i < rows.length; i++) {
    const row = [], cols = rows[i].querySelectorAll('td, th');
    for (let j = 0; j < cols.length; j++) {
      const input = cols[j].querySelector('input');
      let data = (input ? input.value : cols[j].innerText).replace(/(\r\n|\n|\r)/gm, '').replace(/(\s\s)/gm, ' ');
      data = data.replace(/"/g, '""');
      data = data.replace(/[,$]/g, '');
      row.push('"' + data + '"');
    }
    csv.push(row.join(separator));
  }
  const csv_string = csv.join('\n');
  const filename = table_id + '_' + new Date().getTime() + '.csv';
  const link = document.createElement('a');
  link.style.display = 'none';
  link.setAttribute('target', '_blank');
  link.setAttribute('href', 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + csv_string));
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function number_formatter(v) {
  const l = Math.abs(v) > 999
    ? Math.sign(v) * (Math.abs(v) / 1000).toFixed(1) + "k"
    : Math.sign(v) * Math.abs(v);
  return `$ ${l}`;
}

function notify(status, title, text = '', autotimeout = 3000) {
  new Notify({
    status,
    title,
    text,
    effect: 'fade',
    speed: 300,
    showIcon: true,
    showCloseButton: true,
    autoclose: true,
    autotimeout,
    gap: 20,
    distance: 20,
    type: 1,
    position: 'x-center top',
  });
}

async function copyToClipboard(text) {
  if (!text) return false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const el = document.createElement('textarea');
  el.value = text;
  document.body.appendChild(el);
  el.select();
  document.execCommand('copy');
  document.body.removeChild(el);
  return true;
}

export {
  download_table_as_csv,
  number_formatter,
  notify,
  copyToClipboard,
};
