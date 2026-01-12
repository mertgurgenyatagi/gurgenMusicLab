"""
gurgenMusicLab - A minimalist digital music production environment
"""

import webview
import os
import sys


class Api:
    """Python API exposed to JavaScript"""
    
    def __init__(self, window):
        self._window = window
    
    def minimize(self):
        """Minimize the window"""
        self._window.minimize()
    
    def close(self):
        """Close the application"""
        self._window.destroy()


def get_resource_path(relative_path):
    """Get absolute path to resource, works for dev and for PyInstaller"""
    if hasattr(sys, '_MEIPASS'):
        return os.path.join(sys._MEIPASS, relative_path)
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), relative_path)


def main():
    # Get the path to index.html
    html_path = get_resource_path('index.html')
    
    # Get data directory for persistent storage
    data_dir = os.path.join(os.path.expanduser('~'), '.gurgenMusicLab')
    os.makedirs(data_dir, exist_ok=True)
    
    # Create the window
    window = webview.create_window(
        title='gurgenMusicLab',
        url=html_path,
        width=1000,
        height=625,
        resizable=False,
        frameless=True,
        easy_drag=True,  # Enable dragging from designated areas
        background_color='#050609'
    )
    
    # Create API instance and expose to JS
    api = Api(window)
    window.expose(api.minimize, api.close)
    
    def on_loaded():
        """Trigger audio playback after window loads"""
        window.evaluate_js('window.playLaunchSound && window.playLaunchSound();')
    
    # Start the application with loaded event and persistent storage
    webview.start(debug=False, func=on_loaded, private_mode=False, storage_path=data_dir)


if __name__ == '__main__':
    main()
