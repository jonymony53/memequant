"""Start the loopback dashboard independently of the Finder terminal."""
import json,subprocess,sys,time,os,signal
from pathlib import Path
from urllib.request import urlopen
ROOT=Path(__file__).resolve().parent
URL='http://127.0.0.1:8796/'
# Keep the Mac awake while the collector and the database builder run.
AWAKE=['/usr/bin/caffeinate','-i'] if os.path.exists('/usr/bin/caffeinate') else []
def ready():
    try:
        with urlopen(URL+'stats',timeout=4) as res:
            return 'collected' in json.load(res)
    except (OSError,ValueError):
        return False

def restart_dashboard():
    # A Finder launch must not reuse a server with an expired session proxy.
    def listener():
        return subprocess.run(['/usr/sbin/lsof','-nP','-t','-iTCP:8796','-sTCP:LISTEN'],
                              capture_output=True,text=True).stdout.split()
    ids=listener()
    if not ids:return
    # A hung MemeQuant server (not ready) is still ours and may be restarted after the checks below.
    if len(ids)!=1:
        raise SystemExit('Port 8796 ist belegt. Kein Prozess wurde beendet.')
    pid=ids[0]
    cwd=subprocess.check_output(['/usr/sbin/lsof','-a','-p',pid,'-d','cwd','-Fn'],text=True)
    try:
        cmd=subprocess.check_output(['/bin/ps','-p',pid,'-o','command='],text=True).strip()
        verified=cmd.endswith((' '+str(ROOT/'live.py'),' live.py',' ./live.py'))
    except (PermissionError,subprocess.CalledProcessError):
        files=subprocess.check_output(['/usr/sbin/lsof','-a','-p',pid,'-d','1,2','-Fcn'],text=True).splitlines()
        verified=any(s.lower().startswith('cpython') for s in files) and files.count('n'+str(ROOT/'live-cards.log'))==2
    if ('n'+str(ROOT) not in cwd.splitlines() or
        not verified or listener()!=ids):
        raise SystemExit('Der laufende Server konnte nicht eindeutig zugeordnet werden.')
    try:os.kill(int(pid),signal.SIGTERM)
    except PermissionError:raise SystemExit('macOS hat den Neustart blockiert. MemeQuant.command im Finder öffnen.')
    for _ in range(50):
        if not listener():return
        time.sleep(.1)
    raise SystemExit('MemeQuant reagiert nicht auf den Neustart.')

def stream_python():
    candidates=[sys.executable,'/Library/Frameworks/Python.framework/Versions/3.14/bin/python3',
                '/opt/homebrew/bin/python3','/usr/local/bin/python3']
    for path in dict.fromkeys(candidates):
        if not os.access(path,os.X_OK):continue
        test='import inspect;from websockets.sync.client import connect;assert "ping_interval" in inspect.signature(connect).parameters'
        if subprocess.run([path,'-c',test],capture_output=True).returncode==0:return path
    raise SystemExit('Kein Python mit kompatiblem websockets-Paket gefunden. Server bleibt unverändert.')

def main():
    python=stream_python()
    print('Live-Server mit',python,flush=True)
    if '--restart' in sys.argv:restart_dashboard()
    if not ready():
        if not (ROOT/'analysis.sqlite').exists():
            from bulk import connect,init,seed
            from ranking import rank
            d=connect();init(d);seed(d);d.close()
            rank()
        with (ROOT/'live-cards.log').open('ab') as log:
            server=subprocess.Popen([python,'-u',str(ROOT/'live.py')],cwd=ROOT,
                start_new_session=True,stdin=subprocess.DEVNULL,stdout=log,stderr=log)
        for _ in range(60):
            if ready():break
            if server.poll() is not None:break
            time.sleep(.3)
        if not ready():raise SystemExit('MemeQuant konnte nicht starten. Details in live-cards.log.')
    import socket
    with socket.socket() as sock:
        sock.settimeout(1)
        if sock.connect_ex(('127.0.0.1',8798))!=0:
            with (ROOT/'neural.log').open('ab') as log:
                subprocess.Popen(AWAKE+[python,'-u',str(ROOT/'neural_live.py')],cwd=ROOT,
                    start_new_session=True,stdin=subprocess.DEVNULL,stdout=log,stderr=log)
    # Short-term model: retrain hourly on the live stream, publish only if it beats the current one.
    with (ROOT/'training'/'short.log').open('ab') as log:
        subprocess.Popen(AWAKE+[python,'-u',str(ROOT/'watch_training.py'),'--loop'],cwd=ROOT,
            start_new_session=True,stdin=subprocess.DEVNULL,stdout=log,stderr=log)
    # Wallet database: import settled live launches and rebuild the analysis in the background.
    with (ROOT/'live_ingest.log').open('ab') as log:
        subprocess.Popen(AWAKE+[python,'-u',str(ROOT/'live_ingest.py'),'--loop'],cwd=ROOT,
            start_new_session=True,stdin=subprocess.DEVNULL,stdout=log,stderr=log)
    print(URL)
    if '--no-open' not in sys.argv:
        subprocess.run(['open',URL],check=True)
if __name__=='__main__':main()
