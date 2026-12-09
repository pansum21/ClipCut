import sqlite3, os, json, time

src = 'C:/Users/supri/projects/PANSUMClipping/cookies_vss.db'
dst = 'C:/Users/supri/projects/PANSUMClipping/cookies_extracted.db'
import shutil
shutil.copy2(src, dst)

conn = sqlite3.connect(dst)
cur = conn.cursor()
cur.execute("SELECT name, value, host_key, path, is_secure, is_httponly, expires_utc FROM cookies WHERE host_key LIKE '%youtube%' OR host_key LIKE '%google%' ORDER BY host_key")
rows = cur.fetchall()
print('Total YouTube/Google cookies:', len(rows))

# Print all cookies
for r in rows:
    name, value, host_key, path, is_secure, is_httponly, expires_utc = r
    print(f'{host_key}\t{name}={value[:40]}\thttponly={is_httponly}\tsecure={is_secure}')

# Build Netscape cookies.txt
lines = ['# Netscape HTTP Cookie File']
exp_default = int(time.time()) + 365*24*3600
for r in rows:
    name, value, host_key, path, is_secure, is_httponly, expires_utc = r
    domain = host_key if host_key.startswith('.') else '.' + host_key
    secure = 'TRUE' if is_secure else 'FALSE'
    if expires_utc and expires_utc > 0:
        exp = (expires_utc - 11644473600000000) // 1000000
    else:
        exp = exp_default
    lines.append(f'{domain}\tTRUE\t{path}\t{secure}\t{exp}\t{name}\t{value}')

content = '\n'.join(lines) + '\n'
with open('C:/Users/supri/projects/PANSUMClipping/yt_all_cookies.txt', 'w') as f:
    f.write(content)

payload = {'cookies': content}
with open('C:/Users/supri/projects/PANSUMClipping/cookies_all_payload.json', 'w') as f:
    json.dump(payload, f)

print('\nCookies written to yt_all_cookies.txt')
print('Payload written to cookies_all_payload.json')
conn.close()
os.remove(dst)
print('Done')
