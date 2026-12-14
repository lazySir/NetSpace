import unittest
from network_store import NetworkStore
from test_network_store import peer, scan


class OrganizeTests(unittest.TestCase):
    def setUp(self):
        self.store = NetworkStore()
        self.addCleanup(self.store.close)
        self.first = self.store.record_scan(scan(peer()))
        self.network = self.first['networkId']
        self.device = self.first['devices'][1]['deviceKey']

    def test_custom_fields_stay_with_device_not_snapshot(self):
        fields = dict(category='平板', tags='工作, 客厅', icon='tablet')
        self.store.update_profile(self.network, self.device, fields)
        after = self.store.record_scan(scan(peer(ip='192.168.50.40')))
        for key, value in fields.items():
            self.assertEqual(after['devices'][1]['profile'][key], value)
            self.assertNotIn(key, self.store.get_scan(self.first['scanId'])['devices'][1]['profile'])
        self.assertNotIn('tags', after['devices'][0]['profile'])

    def test_invalid_fields_leave_original_intact(self):
        for fields in [dict(icon='../bad'), dict(tags='x'*121), dict(category='x'*25), dict(icon=True), dict(tags=['bad'])]:
            with self.assertRaises(ValueError):
                self.store.update_profile(self.network, self.device, fields)
        self.assertNotIn('icon', self.store.get_devices(self.network)[1]['profile'])
