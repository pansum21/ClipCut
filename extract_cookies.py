import sqlite3, shutil, os, json, time

src = 'C:/Users/supri/AppData/Roaming/Freebuff/Network/Cookies'
dst = 'C:/Users/supri/projects/PANSUMClipping/cookies_copy.db'
shutil.copy2(src, dst)
conn = sqlite3.connect(dst)
cur = conn.cursor()
cur.execute("SELECT name, value, host_key, path, is_secure, is_httponly, expires_utc FROM cookies WHERE host_key LIKE '%youtube%' OR host_key LIKE '%google%' ORDER BY host_key")
rows = cur.fetchall()
print('Total YouTube/Google cookies:', len(rows))

# Build Netscape cookies.txt for youtube.com
lines = ['# Netscape HTTP Cookie File']
exp_default = int(time.time()) + 365*24*3600
for r in rows:
    name, value, host_key, path, is_secure, is_httponly, expires_utc = r
    domain = host_key if host_key.startswith('.') else '.' + host_key
    secure = 'TRUE' if is_secure else 'FALSE'
    # expires_utc is in microseconds since 1601; convert to unix
    if expires_utc and expires_utc > 0:
        exp = (expires_utc - 11644473600000000) // 1000000
    else:
        exp = exp_default
    lines.append(f'{domain}\tTRUE\t{path}\t{secure}\t{exp}\t{name}\t{value}')

content = '\n'.join(lines) + '\n'
with open('C:/Users/supri/projects/PANSUMClipping/yt_real_cookies.txt', 'w') as f:
    f.write(content)

# Also save as JSON payload
payload = {'cookies': content}
with open('C:/Users/supri/projects/PANSUMClipping/cookies_real_payload.json', 'w') as f:
    json.dump(payload, f)

print('Cookies written to yt_real_cookies.txt')
print('Payload written to cookies_real_payload.json')
conn.close()
os.remove(dst)
print('Done')
