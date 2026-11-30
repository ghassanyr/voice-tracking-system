import os 
if not os.path.exists(path):  
    os.makedirs(path, exist_ok=True)  
filepath = os.path.join(path, 'page.tsx') 
content = '''' 
